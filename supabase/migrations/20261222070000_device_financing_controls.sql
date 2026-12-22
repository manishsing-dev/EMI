-- RBI-2026 aligned self-managed device financing controls.
-- Enforces graded overdue timelines (30+ DPD partial, 60+ DPD full with 7-day advance notice),
-- dispute holds, automatic 1-hour restoration/release SLAs, and zero personal-data collection.

create table public.device_control_notices (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  notice_type text not null check (notice_type in ('reminder', 'partial_notice', 'full_advance_notice')),
  channel text not null check (channel in ('sms', 'email', 'in_app', 'written')),
  note text not null check (length(trim(note)) between 3 and 500),
  sent_at timestamptz not null default now(),
  actor uuid default auth.uid(),
  foreign key (shop, loan) references public.agreements(shop, id)
);
create index device_notices_by_loan on public.device_control_notices(shop, loan, sent_at desc);

create table public.device_control_commands (
  id uuid primary key default gen_random_uuid(),
  seq bigserial unique not null,
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  action text not null check (action in (
    'request_partial_restriction',
    'request_full_restriction',
    'restore_access',
    'release_permanently'
  )),
  status text not null default 'pending' check (status in ('pending', 'completed', 'cancelled')),
  reason text not null check (length(trim(reason)) between 3 and 500),
  requested_at timestamptz not null default now(),
  sla_due_at timestamptz,
  completed_at timestamptz,
  actor uuid default auth.uid(),
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, device) references public.devices(shop, id)
);
create index device_commands_by_loan on public.device_control_commands(shop, loan, seq desc);

create table public.device_management_status (
  device uuid primary key,
  shop uuid not null,
  loan uuid not null unique,
  enrollment_mode text not null default 'unmanaged' check (enrollment_mode in ('unmanaged', 'device_owner_dpc', 'released')),
  applied_tier text not null default 'unrestricted' check (applied_tier in ('unrestricted', 'partial', 'full', 'released')),
  emergency_allowed boolean not null default true check (emergency_allowed = true),
  incoming_calls_allowed boolean not null default true check (incoming_calls_allowed = true),
  app_version text not null check (length(trim(app_version)) between 1 and 40),
  last_checkin_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, device) references public.devices(shop, id)
);

alter table public.device_control_notices enable row level security;
alter table public.device_control_commands enable row level security;
alter table public.device_management_status enable row level security;

revoke all on public.device_control_notices, public.device_control_commands, public.device_management_status
  from public, anon, authenticated;
grant select on public.device_control_notices, public.device_control_commands, public.device_management_status
  to authenticated;

create policy read_device_notices on public.device_control_notices for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));
create policy read_device_commands on public.device_control_commands for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));
create policy read_device_status on public.device_management_status for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

create trigger log_change after insert or update or delete on public.device_control_notices
  for each row execute function public.log_change();
create trigger log_change after insert or update or delete on public.device_control_commands
  for each row execute function public.log_change();

create function emilock_private.loan_compliance_snapshot(p_shop uuid, p_loan uuid)
returns table (
  balance bigint,
  dpd int,
  overdue_amount bigint,
  on_hold boolean,
  active_tier text,
  has_partial_notice boolean,
  has_full_advance_notice boolean,
  full_notice_ready_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with today_ist as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ),
  paid as (
    select coalesce(sum(e.amount), 0)::bigint as amount
    from public.entries e
    where e.shop = p_shop and e.loan = p_loan
  ),
  plan as (
    select
      i.due,
      i.amount,
      sum(i.amount) over (order by i.seq) as cum_due
    from public.installments i
    where i.shop = p_shop and i.loan = p_loan
  ),
  unpaid as (
    select
      p.due,
      greatest(0, least(p.amount, p.cum_due - (select amount from paid)))::bigint as remaining
    from plan p
    where p.cum_due > (select amount from paid)
  ),
  latest_cmd as (
    select c.action
    from public.device_control_commands c
    where c.shop = p_shop and c.loan = p_loan and c.status <> 'cancelled'
    order by c.seq desc
    limit 1
  ),
  earliest_full_notice as (
    select min(n.sent_at) + interval '7 days' as ready_at
    from public.device_control_notices n
    where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'full_advance_notice'
  )
  select
    coalesce((select sum(remaining) from unpaid), 0)::bigint,
    coalesce(greatest(0, ((select d from today_ist) - (select min(due) from unpaid))::int), 0),
    coalesce((select sum(remaining) from unpaid where due < (select d from today_ist)), 0)::bigint,
    exists (
      select 1 from public.cases x
      where x.shop = p_shop and x.loan = p_loan and x.resolution is null
    ),
    case (select action from latest_cmd)
      when 'request_partial_restriction' then 'partial'
      when 'request_full_restriction' then 'full'
      when 'release_permanently' then 'released'
      else 'unrestricted'
    end,
    exists (
      select 1 from public.device_control_notices n
      where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'partial_notice'
    ),
    exists (
      select 1 from public.device_control_notices n
      where n.shop = p_shop and n.loan = p_loan
        and n.notice_type = 'full_advance_notice'
        and n.sent_at <= now() - interval '7 days'
    ),
    (select ready_at from earliest_full_notice);
$$;

create function emilock_private.record_device_notice(
  p_shop uuid,
  p_loan uuid,
  p_notice_type text,
  p_channel text,
  p_note text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  created_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_notice_type not in ('reminder', 'partial_notice', 'full_advance_notice')
     or p_channel not in ('sms', 'email', 'in_app', 'written')
     or coalesce(length(trim(p_note)), 0) not between 3 and 500
  then raise exception 'Invalid notice details' using errcode = '22023'; end if;
  if not exists (
    select 1 from public.agreements where shop = p_shop and id = p_loan
  ) then raise exception 'Agreement unavailable' using errcode = '42501'; end if;
  insert into public.device_control_notices(shop, loan, notice_type, channel, note, actor)
  values (p_shop, p_loan, p_notice_type, p_channel, trim(p_note), auth.uid())
  returning id into created_id;
  return created_id;
end $$;

create function public.record_device_notice(
  p_shop uuid,
  p_loan uuid,
  p_notice_type text,
  p_channel text,
  p_note text
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.record_device_notice(p_shop, p_loan, p_notice_type, p_channel, p_note);
$$;

create function emilock_private.issue_device_control_command(
  p_shop uuid,
  p_loan uuid,
  p_action text,
  p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  snap record;
  cmd_id uuid;
  sla timestamptz := null;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_action not in (
    'request_partial_restriction',
    'request_full_restriction',
    'restore_access',
    'release_permanently'
  ) or coalesce(length(trim(p_reason)), 0) not between 3 and 500
  then raise exception 'Invalid control command' using errcode = '22023'; end if;

  select a.device into loan_device
  from public.agreements a
  where a.shop = p_shop and a.id = p_loan
  for update;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  select * into snap from emilock_private.loan_compliance_snapshot(p_shop, p_loan);

  if snap.active_tier = 'released' and p_action <> 'release_permanently' then
    raise exception 'Device has already been permanently released' using errcode = 'EM108';
  end if;

  if p_action = 'request_partial_restriction' then
    if snap.on_hold then
      raise exception 'Restrictions are blocked while a dispute is open' using errcode = 'EM101';
    end if;
    if snap.balance <= 0 then
      raise exception 'Agreement is fully paid' using errcode = 'EM102';
    end if;
    if snap.dpd < 30 then
      raise exception 'Partial restrictions are prohibited before 30 days past due' using errcode = 'EM103';
    end if;
    if not snap.has_partial_notice then
      raise exception 'Record a formal partial default notice before restricting' using errcode = 'EM104';
    end if;
  elsif p_action = 'request_full_restriction' then
    if snap.on_hold then
      raise exception 'Restrictions are blocked while a dispute is open' using errcode = 'EM101';
    end if;
    if snap.balance <= 0 then
      raise exception 'Agreement is fully paid' using errcode = 'EM102';
    end if;
    if snap.dpd < 60 then
      raise exception 'Full restrictions are prohibited before 60 days past due' using errcode = 'EM105';
    end if;
    if not snap.has_full_advance_notice then
      raise exception 'A 7-day advance notice is required before full restriction' using errcode = 'EM106';
    end if;
  elsif p_action = 'restore_access' then
    sla := now() + interval '1 hour';
  elsif p_action = 'release_permanently' then
    if snap.balance > 0 then
      raise exception 'Permanent release requires zero remaining balance' using errcode = 'EM107';
    end if;
    sla := now() + interval '1 hour';
  end if;

  update public.device_control_commands
  set status = 'cancelled'
  where shop = p_shop and loan = p_loan and status = 'pending';

  insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
  values (p_shop, p_loan, loan_device, p_action, 'pending', trim(p_reason), sla, auth.uid())
  returning id into cmd_id;

  return cmd_id;
end $$;

create function public.issue_device_control_command(
  p_shop uuid,
  p_loan uuid,
  p_action text,
  p_reason text
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.issue_device_control_command(p_shop, p_loan, p_action, p_reason);
$$;

create function emilock_private.complete_device_control_command(p_shop uuid, p_command uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  update public.device_control_commands
  set status = 'completed', completed_at = now()
  where shop = p_shop and id = p_command and status = 'pending';
  if not found then
    raise exception 'Pending command not found' using errcode = '22023';
  end if;
end $$;

create function public.complete_device_control_command(p_shop uuid, p_command uuid)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.complete_device_control_command(p_shop, p_command);
$$;

create function emilock_private.auto_restore_on_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  snap record;
begin
  if new.amount <= 0 then return null; end if;
  select a.device into loan_device from public.agreements a where a.shop = new.shop and a.id = new.loan;
  select * into snap from emilock_private.loan_compliance_snapshot(new.shop, new.loan);

  if snap.balance = 0 and snap.active_tier <> 'released' then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = new.shop and loan = new.loan and status = 'pending';
    insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
    values (
      new.shop, new.loan, loan_device, 'release_permanently', 'pending',
      'Auto-queued after full repayment cleared balance', now() + interval '1 hour', auth.uid()
    );
  elsif (snap.active_tier = 'partial' and snap.dpd < 30)
     or (snap.active_tier = 'full' and snap.dpd < 60) then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = new.shop and loan = new.loan and status = 'pending';
    insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
    values (
      new.shop, new.loan, loan_device, 'restore_access', 'pending',
      'Auto-queued after payment reduced overdue days', now() + interval '1 hour', auth.uid()
    );
  end if;
  return null;
end $$;

create trigger zz_auto_restore_on_payment after insert on public.entries
  for each row execute function emilock_private.auto_restore_on_payment();

create function emilock_private.auto_restore_on_dispute()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  snap record;
begin
  if new.resolution is not null then return null; end if;
  select a.device into loan_device from public.agreements a where a.shop = new.shop and a.id = new.loan;
  select * into snap from emilock_private.loan_compliance_snapshot(new.shop, new.loan);
  if snap.active_tier in ('partial', 'full') then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = new.shop and loan = new.loan and status = 'pending';
    insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
    values (
      new.shop, new.loan, loan_device, 'restore_access', 'pending',
      'Auto-queued while open dispute is reviewed', now() + interval '1 hour', auth.uid()
    );
  end if;
  return null;
end $$;

create trigger zz_auto_restore_on_dispute after insert on public.cases
  for each row execute function emilock_private.auto_restore_on_dispute();

create function emilock_private.device_control_overview(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(item order by (item->>'dpd')::int desc, item->>'model' asc)
    from (
      select jsonb_build_object(
        'loan', a.id,
        'device', a.device,
        'model', d.model,
        'serial_tail', d.serial_tail,
        'customer_name', c.name,
        'branch', d.branch,
        'balance', snap.balance,
        'dpd', snap.dpd,
        'overdue_amount', snap.overdue_amount,
        'on_hold', snap.on_hold,
        'active_tier', snap.active_tier,
        'has_partial_notice', snap.has_partial_notice,
        'has_full_advance_notice', snap.has_full_advance_notice,
        'full_notice_ready_at', snap.full_notice_ready_at,
        'eligible_stage', case
          when snap.active_tier = 'released' then 'released'
          when snap.balance = 0 then 'release'
          when snap.on_hold then 'hold'
          when snap.dpd >= 60 then 'full'
          when snap.dpd >= 30 then 'partial'
          else 'reminders'
        end,
        'pending_command', (
          select jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at
          )
          from public.device_control_commands cmd
          where cmd.shop = a.shop and cmd.loan = a.id and cmd.status = 'pending'
          order by cmd.seq desc
          limit 1
        ),
        'dpc_status', (
          select jsonb_build_object(
            'enrollment_mode', st.enrollment_mode,
            'applied_tier', st.applied_tier,
            'app_version', st.app_version,
            'last_checkin_at', st.last_checkin_at
          )
          from public.device_management_status st
          where st.shop = a.shop and st.loan = a.id
        ),
        'notices', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', n.id,
            'notice_type', n.notice_type,
            'channel', n.channel,
            'note', n.note,
            'sent_at', n.sent_at
          ) order by n.sent_at desc)
          from (
            select * from public.device_control_notices n2
            where n2.shop = a.shop and n2.loan = a.id
            order by n2.sent_at desc
            limit 10
          ) n
        ), '[]'),
        'commands', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'status', cmd.status,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at,
            'completed_at', cmd.completed_at
          ) order by cmd.seq desc)
          from (
            select * from public.device_control_commands cmd2
            where cmd2.shop = a.shop and cmd2.loan = a.id
            order by cmd2.seq desc
            limit 10
          ) cmd
        ), '[]')
      ) as item
      from public.agreements a
      join public.customers c on c.shop = a.shop and c.id = a.customer
      join public.devices d on d.shop = a.shop and d.id = a.device
      cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
      where a.shop = p_shop
    ) rows
  ), '[]');
end $$;

create function public.device_control_overview(p_shop uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.device_control_overview(p_shop);
$$;

create function emilock_private.customer_device_policy()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'agreement_id', a.id,
    'device_model', d.model,
    'shop_name', s.name,
    'balance', snap.balance,
    'dpd', snap.dpd,
    'on_hold', snap.on_hold,
    'policy_tier', snap.active_tier,
    'policy_version', 'RBI-2026-v1',
    'emergency_numbers', jsonb_build_array('112', '100', '108'),
    'keep_incoming_calls_sms', true,
    'pending_command', (
      select jsonb_build_object(
        'id', cmd.id,
        'action', cmd.action,
        'sla_due_at', cmd.sla_due_at,
        'requested_at', cmd.requested_at
      )
      from public.device_control_commands cmd
      where cmd.shop = a.shop and cmd.loan = a.id and cmd.status = 'pending'
      order by cmd.seq desc
      limit 1
    ),
    'dpc_status', (
      select jsonb_build_object(
        'enrollment_mode', st.enrollment_mode,
        'applied_tier', st.applied_tier,
        'last_checkin_at', st.last_checkin_at
      )
      from public.device_management_status st
      where st.shop = a.shop and st.loan = a.id
    ),
    'recent_notices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'notice_type', n.notice_type,
        'sent_at', n.sent_at
      ) order by n.sent_at desc)
      from (
        select * from public.device_control_notices n2
        where n2.shop = a.shop and n2.loan = a.id
        order by n2.sent_at desc
        limit 5
      ) n
    ), '[]')
  ) order by a.accepted_at desc), '[]')
  from emilock_private.customer_accounts ca
  join auth.users u on u.id = ca.account and u.email_confirmed_at is not null
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  join public.shops s on s.id = a.shop
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where ca.account = auth.uid();
$$;

create function public.customer_device_policy()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.customer_device_policy();
$$;

create function emilock_private.report_device_dpc_status(
  p_agreement uuid,
  p_enrollment_mode text,
  p_applied_tier text,
  p_app_version text,
  p_completed_command uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target_shop uuid;
  target_device uuid;
begin
  if p_enrollment_mode not in ('unmanaged', 'device_owner_dpc', 'released')
     or p_applied_tier not in ('unrestricted', 'partial', 'full', 'released')
     or coalesce(length(trim(p_app_version)), 0) not between 1 and 40
  then raise exception 'Invalid device status' using errcode = '22023'; end if;

  select a.shop, a.device into target_shop, target_device
  from emilock_private.customer_accounts ca
  join auth.users u on u.id = ca.account and u.email_confirmed_at is not null
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  where ca.account = auth.uid() and a.id = p_agreement;
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  insert into public.device_management_status(
    device, shop, loan, enrollment_mode, applied_tier, emergency_allowed, incoming_calls_allowed, app_version, last_checkin_at
  )
  values (
    target_device, target_shop, p_agreement, p_enrollment_mode, p_applied_tier, true, true, trim(p_app_version), now()
  )
  on conflict (device) do update set
    enrollment_mode = excluded.enrollment_mode,
    applied_tier = excluded.applied_tier,
    emergency_allowed = true,
    incoming_calls_allowed = true,
    app_version = excluded.app_version,
    last_checkin_at = now();

  if p_completed_command is not null and (
    p_enrollment_mode = 'device_owner_dpc'
    or (p_enrollment_mode = 'released' and p_applied_tier = 'released')
  ) then
    update public.device_control_commands
    set status = 'completed', completed_at = now()
    where shop = target_shop
      and loan = p_agreement
      and id = p_completed_command
      and status = 'pending';
  end if;
end $$;

create function public.report_device_dpc_status(
  p_agreement uuid,
  p_enrollment_mode text,
  p_applied_tier text,
  p_app_version text,
  p_completed_command uuid default null
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.report_device_dpc_status(
    p_agreement, p_enrollment_mode, p_applied_tier, p_app_version, p_completed_command
  );
$$;

revoke execute on function
  emilock_private.loan_compliance_snapshot(uuid, uuid),
  emilock_private.auto_restore_on_payment(),
  emilock_private.auto_restore_on_dispute(),
  emilock_private.record_device_notice(uuid, uuid, text, text, text),
  public.record_device_notice(uuid, uuid, text, text, text),
  emilock_private.issue_device_control_command(uuid, uuid, text, text),
  public.issue_device_control_command(uuid, uuid, text, text),
  emilock_private.complete_device_control_command(uuid, uuid),
  public.complete_device_control_command(uuid, uuid),
  emilock_private.device_control_overview(uuid),
  public.device_control_overview(uuid),
  emilock_private.customer_device_policy(),
  public.customer_device_policy(),
  emilock_private.report_device_dpc_status(uuid, text, text, text, uuid),
  public.report_device_dpc_status(uuid, text, text, text, uuid)
  from public, anon, authenticated;

grant execute on function
  public.record_device_notice(uuid, uuid, text, text, text),
  emilock_private.record_device_notice(uuid, uuid, text, text, text),
  public.issue_device_control_command(uuid, uuid, text, text),
  emilock_private.issue_device_control_command(uuid, uuid, text, text),
  public.complete_device_control_command(uuid, uuid),
  emilock_private.complete_device_control_command(uuid, uuid),
  public.device_control_overview(uuid),
  emilock_private.device_control_overview(uuid),
  public.customer_device_policy(),
  emilock_private.customer_device_policy(),
  public.report_device_dpc_status(uuid, text, text, text, uuid),
  emilock_private.report_device_dpc_status(uuid, text, text, text, uuid)
  to authenticated;
