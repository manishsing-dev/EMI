-- Safety Guard Corporate MDM Full Schema & Security Hardening (additive only)
-- 1. Platform-admin-only guard for shops.management_mode (prevents EMI shops from switching to corporate_mdm).
-- 2. Employee directory & device assignment history with strict shop-scoped RLS.
-- 3. Remote wipe command (owner-only, aal2, exact asset ID confirmation, immutable audit log).
-- 4. Managed Google Play app request tracking (awaiting Google Enterprise binding).
-- 5. Enriched device status response for zero-login always-on Android employee/device display.
-- Background stealth location inserts remain strictly blocked by reject_background_location().

-- 1. Platform admin guard for shops.management_mode
create table if not exists emilock_private.platform_admins (
  actor uuid primary key,
  granted_at timestamptz not null default now(),
  note text
);
alter table emilock_private.platform_admins enable row level security;
revoke all on emilock_private.platform_admins from public, anon, authenticated;

create or replace function emilock_private.guard_shop_management_mode()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  jwt_role text := coalesce(auth.jwt()->>'role', '');
  caller_uid uuid := auth.uid();
  is_platform_admin boolean := false;
begin
  if tg_op = 'INSERT' and new.management_mode = 'emi_financing' then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.management_mode is not distinct from old.management_mode then
    return new;
  end if;

  if jwt_role = 'service_role' or caller_uid is null then
    return new;
  end if;

  select exists(
    select 1 from emilock_private.platform_admins p where p.actor = caller_uid
  ) into is_platform_admin;

  if not is_platform_admin then
    raise exception 'Only an authorized platform admin may change management_mode' using errcode = '42501';
  end if;

  return new;
end $$;

revoke all on function emilock_private.guard_shop_management_mode() from public, anon, authenticated;

drop trigger if exists zz_guard_shop_management_mode on public.shops;
create trigger zz_guard_shop_management_mode
  before insert or update of management_mode on public.shops
  for each row execute function emilock_private.guard_shop_management_mode();

-- 2. Extend command CHECK constraints for WIPE_DEVICE / remote_wipe
alter table public.device_control_commands
  drop constraint if exists device_control_commands_action_check;
alter table public.device_control_commands
  add constraint device_control_commands_action_check check (action in (
    'request_partial_restriction',
    'request_full_restriction',
    'restore_access',
    'release_permanently',
    'ring_phone',
    'stop_ring',
    'locate_device',
    'remote_wipe'
  ));

alter table public.device_commands
  drop constraint if exists device_commands_command_type_check;
alter table public.device_commands
  add constraint device_commands_command_type_check check (command_type in (
    'REMIND',
    'PARTIAL_RESTRICT',
    'FULL_RESTRICT',
    'UNLOCK',
    'RELEASE_DEVICE',
    'RING_PHONE',
    'STOP_RING',
    'LOCATE_DEVICE',
    'WIPE_DEVICE'
  ));

create or replace function emilock_private.mirror_control_command()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cmd_type text;
  trig_type text;
  role_name text := coalesce((select m.role from public.members m where m.shop = new.shop and m.actor = auth.uid()), 'system');
begin
  cmd_type := case new.action
    when 'request_partial_restriction' then 'PARTIAL_RESTRICT'
    when 'request_full_restriction' then 'FULL_RESTRICT'
    when 'restore_access' then 'UNLOCK'
    when 'release_permanently' then 'RELEASE_DEVICE'
    when 'ring_phone' then 'RING_PHONE'
    when 'stop_ring' then 'STOP_RING'
    when 'locate_device' then 'LOCATE_DEVICE'
    when 'remote_wipe' then 'WIPE_DEVICE'
  end;
  trig_type := case
    when new.action = 'release_permanently' then 'closure'
    when new.action = 'remote_wipe' then 'manual_restore'
    when new.action = 'restore_access' and new.reason ilike '%dispute%' then 'dispute'
    when new.action = 'restore_access' and new.reason ilike '%payment%' then 'payment'
    when new.action = 'restore_access' then 'manual_restore'
    else null
  end;
  perform emilock_private.enqueue_device_command(
    new.shop,
    new.loan,
    new.device,
    cmd_type,
    'ctrl:' || new.id::text,
    jsonb_build_object('reason', new.reason, 'sla_due_at', new.sla_due_at),
    trig_type,
    null,
    emilock_private.derive_compliance_state(new.shop, new.loan),
    role_name
  );
  return null;
end $$;

-- 3. Remote wipe RPC: owner-only, aal2, corporate_mdm only, exact asset ID confirmation
create or replace function public.issue_corporate_remote_wipe(
  p_shop uuid,
  p_loan uuid,
  p_confirm_asset_id text,
  p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  shop_mode text;
  agr record;
  cmd_id uuid;
  clean_confirm text := lower(trim(coalesce(p_confirm_asset_id, '')));
  clean_reason text := trim(coalesce(p_reason, ''));
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if length(clean_reason) not between 5 and 500 then
    raise exception 'Enter a wipe reason between 5 and 500 characters' using errcode = '22023';
  end if;

  select s.management_mode into shop_mode from public.shops s where s.id = p_shop;
  if shop_mode is distinct from 'corporate_mdm' then
    raise exception 'Remote wipe is only allowed for corporate_mdm organizations' using errcode = '42501';
  end if;

  select a.id, a.device, a.enrollment_reference into agr
  from public.agreements a
  where a.shop = p_shop and a.id = p_loan
  for update;
  if not found then raise exception 'Asset unavailable' using errcode = '42501'; end if;

  if clean_confirm = '' or (
    clean_confirm <> lower(agr.id::text)
    and clean_confirm <> lower(left(agr.id::text, 8))
    and (agr.enrollment_reference is null or clean_confirm <> lower(agr.enrollment_reference))
  ) then
    raise exception 'Asset ID confirmation does not match this device' using errcode = '22023';
  end if;

  update public.device_control_commands
  set status = 'cancelled'
  where shop = p_shop and loan = p_loan and status = 'pending'
    and action not in ('ring_phone', 'stop_ring', 'locate_device');

  insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
  values (p_shop, p_loan, agr.device, 'remote_wipe', 'pending', clean_reason, null, auth.uid())
  returning id into cmd_id;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'device_control.remote_wipe_requested',
    null, emilock_private.derive_compliance_state(p_shop, p_loan),
    jsonb_build_object('command_id', cmd_id, 'reason', clean_reason, 'confirmed_asset_id', clean_confirm)
  );

  return cmd_id;
end $$;

revoke all on function public.issue_corporate_remote_wipe(uuid, uuid, text, text) from public, anon;
grant execute on function public.issue_corporate_remote_wipe(uuid, uuid, text, text) to authenticated;

-- 4. Corporate employee directory
create table if not exists public.corporate_employees (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 120),
  employee_code text not null check (length(trim(employee_code)) between 1 and 40),
  department text not null default '' check (length(department) <= 80),
  phone text not null default '' check (length(phone) <= 24),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop, employee_code),
  unique (shop, id)
);

create index if not exists corporate_employees_shop_active_idx
  on public.corporate_employees (shop, active, name);

alter table public.corporate_employees enable row level security;
revoke all on public.corporate_employees from public, anon, authenticated;
grant select on public.corporate_employees to authenticated;

drop policy if exists read_corporate_employees on public.corporate_employees;
create policy read_corporate_employees on public.corporate_employees for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_employees.shop and m.actor = auth.uid() and m.role in ('owner', 'cashier')
  ));

-- 5. Device assignment history
create table if not exists public.corporate_device_assignments (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  employee_id uuid not null,
  assigned_at timestamptz not null default now(),
  returned_at timestamptz,
  assigned_by uuid default auth.uid(),
  note text not null default '' check (length(note) <= 500),
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade,
  foreign key (shop, device) references public.devices(shop, id) on delete cascade,
  foreign key (shop, employee_id) references public.corporate_employees(shop, id) on delete restrict
);

create index if not exists corporate_assignments_shop_loan_idx
  on public.corporate_device_assignments (shop, loan, assigned_at desc);
create index if not exists corporate_assignments_shop_device_idx
  on public.corporate_device_assignments (shop, device);
create index if not exists corporate_assignments_employee_idx
  on public.corporate_device_assignments (shop, employee_id, assigned_at desc);

alter table public.corporate_device_assignments enable row level security;
revoke all on public.corporate_device_assignments from public, anon, authenticated;
grant select on public.corporate_device_assignments to authenticated;

drop policy if exists read_corporate_assignments on public.corporate_device_assignments;
create policy read_corporate_assignments on public.corporate_device_assignments for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_device_assignments.shop and m.actor = auth.uid() and m.role in ('owner', 'cashier')
  ));

-- 6. Managed Google Play app request tracking (no fake silent-install success)
create table if not exists public.corporate_managed_apps (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id) on delete cascade,
  package_name text not null check (package_name ~ '^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$'),
  display_name text not null check (length(trim(display_name)) between 1 and 120),
  action_type text not null check (action_type in ('install', 'remove')),
  status text not null default 'awaiting_google_enterprise'
    check (status in ('awaiting_google_enterprise', 'queued', 'applied', 'failed')),
  requested_by uuid default auth.uid(),
  requested_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists corporate_managed_apps_shop_idx
  on public.corporate_managed_apps (shop, requested_at desc);

alter table public.corporate_managed_apps enable row level security;
revoke all on public.corporate_managed_apps from public, anon, authenticated;
grant select on public.corporate_managed_apps to authenticated;

drop policy if exists read_corporate_managed_apps on public.corporate_managed_apps;
create policy read_corporate_managed_apps on public.corporate_managed_apps for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_managed_apps.shop and m.actor = auth.uid() and m.role in ('owner', 'cashier')
  ));

-- 7. Corporate MDM Employee & Assignment RPCs
create or replace function public.corporate_list_employees(p_shop uuid, p_search text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q text := '%' || lower(trim(coalesce(p_search, ''))) || '%';
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', e.id,
      'name', e.name,
      'employee_code', e.employee_code,
      'department', e.department,
      'phone', e.phone,
      'active', e.active,
      'created_at', e.created_at,
      'updated_at', e.updated_at
    ) order by e.active desc, e.name asc)
    from public.corporate_employees e
    where e.shop = p_shop
      and (trim(coalesce(p_search, '')) = '' or lower(e.name) like q or lower(e.employee_code) like q or lower(e.department) like q or lower(e.phone) like q)
  ), '[]'::jsonb);
end $$;

create or replace function public.corporate_upsert_employee(
  p_shop uuid,
  p_id uuid,
  p_name text,
  p_employee_code text,
  p_department text default '',
  p_phone text default ''
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  row_data public.corporate_employees%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if p_id is null then
    insert into public.corporate_employees(shop, name, employee_code, department, phone)
    values (p_shop, trim(p_name), trim(p_employee_code), trim(coalesce(p_department, '')), trim(coalesce(p_phone, '')))
    returning * into row_data;
  else
    update public.corporate_employees
    set name = trim(p_name),
        employee_code = trim(p_employee_code),
        department = trim(coalesce(p_department, '')),
        phone = trim(coalesce(p_phone, '')),
        updated_at = now()
    where shop = p_shop and id = p_id
    returning * into row_data;
    if not found then raise exception 'Employee not found' using errcode = '22023'; end if;

    -- Keep active assigned agreement metadata synced so Android refreshes automatically.
    update public.agreements a
    set employee_code = row_data.employee_code,
        department = row_data.department
    from public.corporate_device_assignments da
    where da.shop = p_shop and da.employee_id = row_data.id and da.returned_at is null
      and a.shop = p_shop and a.id = da.loan;
  end if;

  return jsonb_build_object(
    'id', row_data.id, 'name', row_data.name, 'employee_code', row_data.employee_code,
    'department', row_data.department, 'phone', row_data.phone, 'active', row_data.active
  );
end $$;

create or replace function public.corporate_set_employee_active(
  p_shop uuid,
  p_id uuid,
  p_active boolean
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.corporate_employees
  set active = p_active, updated_at = now()
  where shop = p_shop and id = p_id;
  if not found then raise exception 'Employee not found' using errcode = '22023'; end if;
end $$;

create or replace function public.corporate_assign_device(
  p_shop uuid,
  p_loan uuid,
  p_employee_id uuid,
  p_note text default ''
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  emp public.corporate_employees%rowtype;
  agr record;
  assign_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select * into emp from public.corporate_employees where shop = p_shop and id = p_employee_id and active = true;
  if not found then raise exception 'Active employee not found' using errcode = '22023'; end if;

  select a.id, a.device into agr from public.agreements a where a.shop = p_shop and a.id = p_loan for update;
  if not found then raise exception 'Asset unavailable' using errcode = '42501'; end if;

  update public.corporate_device_assignments
  set returned_at = now()
  where shop = p_shop and loan = p_loan and returned_at is null;

  insert into public.corporate_device_assignments(shop, loan, device, employee_id, note, assigned_by)
  values (p_shop, p_loan, agr.device, emp.id, trim(coalesce(p_note, '')), auth.uid())
  returning id into assign_id;

  update public.agreements
  set employee_code = emp.employee_code,
      department = emp.department
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'corporate.device_assigned',
    null, emilock_private.derive_compliance_state(p_shop, p_loan),
    jsonb_build_object('assignment_id', assign_id, 'employee_id', emp.id, 'employee_code', emp.employee_code, 'department', emp.department)
  );

  return assign_id;
end $$;

create or replace function public.corporate_return_device(
  p_shop uuid,
  p_loan uuid,
  p_note text default ''
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.corporate_device_assignments
  set returned_at = now(),
      note = case when trim(coalesce(p_note, '')) <> '' then trim(p_note) else note end
  where shop = p_shop and loan = p_loan and returned_at is null;

  update public.agreements
  set employee_code = null, department = null
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'corporate.device_returned',
    null, emilock_private.derive_compliance_state(p_shop, p_loan),
    jsonb_build_object('note', trim(coalesce(p_note, '')))
  );
end $$;

create or replace function public.corporate_assignment_history(p_shop uuid, p_loan uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', da.id,
      'loan', da.loan,
      'device', da.device,
      'employee_id', da.employee_id,
      'employee_name', e.name,
      'employee_code', e.employee_code,
      'department', e.department,
      'employee_phone', e.phone,
      'assigned_at', da.assigned_at,
      'returned_at', da.returned_at,
      'note', da.note
    ) order by da.assigned_at desc)
    from public.corporate_device_assignments da
    join public.corporate_employees e on e.shop = da.shop and e.id = da.employee_id
    where da.shop = p_shop and (p_loan is null or da.loan = p_loan)
  ), '[]'::jsonb);
end $$;

create or replace function public.corporate_list_managed_apps(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', m.id,
      'package_name', m.package_name,
      'display_name', m.display_name,
      'action_type', m.action_type,
      'status', m.status,
      'requested_at', m.requested_at,
      'updated_at', m.updated_at
    ) order by m.requested_at desc)
    from public.corporate_managed_apps m where m.shop = p_shop
  ), '[]'::jsonb);
end $$;

create or replace function public.corporate_request_managed_app(
  p_shop uuid,
  p_package_name text,
  p_display_name text,
  p_action_type text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  req_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  insert into public.corporate_managed_apps(shop, package_name, display_name, action_type, status, requested_by)
  values (p_shop, trim(p_package_name), trim(p_display_name), p_action_type, 'awaiting_google_enterprise', auth.uid())
  returning id into req_id;

  return req_id;
end $$;

revoke all on function public.corporate_list_employees(uuid, text) from public, anon;
grant execute on function public.corporate_list_employees(uuid, text) to authenticated;
revoke all on function public.corporate_upsert_employee(uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.corporate_upsert_employee(uuid, uuid, text, text, text, text) to authenticated;
revoke all on function public.corporate_set_employee_active(uuid, uuid, boolean) from public, anon;
grant execute on function public.corporate_set_employee_active(uuid, uuid, boolean) to authenticated;
revoke all on function public.corporate_assign_device(uuid, uuid, uuid, text) from public, anon;
grant execute on function public.corporate_assign_device(uuid, uuid, uuid, text) to authenticated;
revoke all on function public.corporate_return_device(uuid, uuid, text) from public, anon;
grant execute on function public.corporate_return_device(uuid, uuid, text) to authenticated;
revoke all on function public.corporate_assignment_history(uuid, uuid) from public, anon;
grant execute on function public.corporate_assignment_history(uuid, uuid) to authenticated;
revoke all on function public.corporate_list_managed_apps(uuid) from public, anon;
grant execute on function public.corporate_list_managed_apps(uuid) to authenticated;
revoke all on function public.corporate_request_managed_app(uuid, text, text, text) from public, anon;
grant execute on function public.corporate_request_managed_app(uuid, text, text, text) to authenticated;

-- 8. Enrich borrower_status_by_token with live employee assignment & confirmed state
create or replace function emilock_private.borrower_status_by_token(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller record;
  res jsonb;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  select jsonb_build_object(
    'agreement_id', a.id,
    'enrollment_reference', a.enrollment_reference,
    'enrollment_status', a.enrollment_status,
    'credential_kind', t.credential_kind,
    'credential_expires_at', t.expires_at,
    'management_mode', s.management_mode,
    'employee_name', coalesce(emp.name, c.name),
    'employee_code', coalesce(emp.employee_code, a.employee_code),
    'department', coalesce(emp.department, a.department),
    'employee_phone', emp.phone,
    'shop_name', s.name,
    'shop_address', s.shop_address,
    'shop_phone', s.shop_phone,
    'shop_maps_url', s.shop_maps_url,
    'upi_vpa', s.upi_vpa,
    'gro_name', s.gro_name,
    'gro_email', s.gro_email,
    'gro_phone', s.gro_phone,
    'customer_name', coalesce(emp.name, c.name),
    'device_brand', d.brand,
    'device_model', d.model,
    'serial_tail', d.serial_tail,
    'price', a.price,
    'deposit', a.deposit,
    'fee', a.fee,
    'method', a.method,
    'bps', a.bps,
    'as_of', (now() at time zone 'Asia/Kolkata')::date,
    'balance', snap.balance,
    'dpd', snap.dpd,
    'on_hold', snap.on_hold,
    'policy_tier', snap.active_tier,
    'requested_state', snap.active_tier,
    'confirmed_state', (
      select h.applied_state from public.device_heartbeats h
      where h.shop = a.shop and h.loan = a.id
      order by h.recorded_at desc limit 1
    ),
    'last_sync_at', (
      select h.recorded_at from public.device_heartbeats h
      where h.shop = a.shop and h.loan = a.id
      order by h.recorded_at desc limit 1
    ),
    'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
    'schedule', coalesce((
      select jsonb_agg(jsonb_build_object('seq', i.seq, 'day', i.due, 'amount', i.amount) order by i.seq)
      from public.installments i where i.shop = a.shop and i.loan = a.id
    ), '[]'),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'reference', e.ref,
        'amount', e.amount,
        'day', (e.posted at time zone 'Asia/Kolkata')::date,
        'mode', e.payment_mode
      ) order by e.posted desc)
      from public.entries e where e.shop = a.shop and e.loan = a.id
    ), '[]')
  ) into res
  from public.agreements a
  join emilock_private.device_enrollment_tokens t on t.shop = a.shop and t.loan = a.id
  join public.shops s on s.id = a.shop
  join public.customers c on c.shop = a.shop and c.id = a.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  left join lateral (
    select e.name, e.employee_code, e.department, e.phone
    from public.corporate_device_assignments da
    join public.corporate_employees e on e.shop = da.shop and e.id = da.employee_id
    where da.shop = a.shop and da.loan = a.id and da.returned_at is null
    order by da.assigned_at desc limit 1
  ) emp on true
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where a.shop = caller.shop and a.id = p_agreement;

  return res;
end $$;
revoke all on function emilock_private.borrower_status_by_token(uuid, text) from public, anon, authenticated;
grant execute on function emilock_private.borrower_status_by_token(uuid, text) to anon, authenticated;
