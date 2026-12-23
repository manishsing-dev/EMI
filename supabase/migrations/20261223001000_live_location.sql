-- Migration: Add LOCATE_DEVICE command and live device location reporting (device_locations).

-- 1. Extend action CHECK on public.device_control_commands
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
    'locate_device'
  ));

-- 2. Extend command_type CHECK on public.device_commands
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
    'LOCATE_DEVICE'
  ));

-- 3. Store device location reports with strict shop/role RLS
create table if not exists public.device_locations (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id) on delete cascade,
  loan uuid not null references public.agreements(id) on delete cascade,
  device uuid not null references public.devices(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m real check (accuracy_m is null or accuracy_m >= 0),
  source text not null default 'gps' check (source in ('gps', 'network', 'fused', 'manual')),
  recorded_at timestamptz not null default now()
);

create index if not exists device_locations_shop_loan_time_idx
  on public.device_locations (shop, loan, recorded_at desc);

alter table public.device_locations enable row level security;

drop policy if exists device_locations_read_staff on public.device_locations;
create policy device_locations_read_staff
  on public.device_locations for select
  to authenticated
  using (
    exists (
      select 1 from public.members m
      where m.shop = device_locations.shop
        and m.actor = auth.uid()
        and m.role in ('owner', 'cashier')
    )
  );

-- 4. Exclude non-lock commands (ring_phone, stop_ring, locate_device) from active_tier calculation
create or replace function emilock_private.loan_compliance_snapshot(p_shop uuid, p_loan uuid)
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
    where c.shop = p_shop and c.loan = p_loan
      and c.status <> 'cancelled'
      and c.action not in ('ring_phone', 'stop_ring', 'locate_device')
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

-- 5. Mirror locate_device into public.device_commands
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
  end;
  trig_type := case
    when new.action = 'release_permanently' then 'closure'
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

-- 6. Allow owner to issue locate_device anytime without cancelling lock/ring commands
create or replace function emilock_private.issue_device_control_command(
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
    'release_permanently',
    'ring_phone',
    'stop_ring',
    'locate_device'
  ) or coalesce(length(trim(p_reason)), 0) not between 3 and 500
  then raise exception 'Invalid control command' using errcode = '22023'; end if;

  select a.device into loan_device
  from public.agreements a
  where a.shop = p_shop and a.id = p_loan
  for update;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  select * into snap from emilock_private.loan_compliance_snapshot(p_shop, p_loan);

  if snap.active_tier = 'released' and p_action not in ('release_permanently', 'stop_ring') then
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

  -- Cancel previous pending command of the same family only.
  if p_action in ('ring_phone', 'stop_ring') then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action in ('ring_phone', 'stop_ring');
  elsif p_action = 'locate_device' then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action = 'locate_device';
  else
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action not in ('ring_phone', 'stop_ring', 'locate_device');
  end if;

  insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
  values (p_shop, p_loan, loan_device, p_action, 'pending', trim(p_reason), sla, auth.uid())
  returning id into cmd_id;

  return cmd_id;
end $$;

-- 7. Device location reporting RPC (authenticated via enrollment token)
create or replace function emilock_private.device_report_location(
  p_agreement uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m real default null,
  p_source text default 'gps',
  p_enrollment_token text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  clean_source text;
begin
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Invalid coordinates' using errcode = '22023';
  end if;
  if p_accuracy_m is not null and p_accuracy_m < 0 then
    raise exception 'Invalid accuracy' using errcode = '22023';
  end if;
  clean_source := case when lower(trim(coalesce(p_source, 'gps'))) in ('gps', 'network', 'fused', 'manual')
    then lower(trim(coalesce(p_source, 'gps'))) else 'gps' end;

  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  insert into public.device_locations(shop, loan, device, lat, lng, accuracy_m, source)
  values (caller.shop, p_agreement, caller.device, p_lat, p_lng, p_accuracy_m, clean_source);
end $$;

create or replace function public.device_report_location(
  p_agreement uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m real default null,
  p_source text default 'gps',
  p_enrollment_token text default null
)
returns void language sql security definer set search_path = '' as $$
  select emilock_private.device_report_location(p_agreement, p_lat, p_lng, p_accuracy_m, p_source, p_enrollment_token);
$$;

revoke all on function
  emilock_private.device_report_location(uuid, double precision, double precision, real, text, text),
  public.device_report_location(uuid, double precision, double precision, real, text, text)
from public;

grant execute on function
  public.device_report_location(uuid, double precision, double precision, real, text, text)
to anon, authenticated;

-- 8. Surface latest_location in device_control_overview
create or replace function emilock_private.device_control_overview(p_shop uuid)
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
        'brand', d.brand,
        'model', d.model,
        'serial_tail', d.serial_tail,
        'imei1_tail', d.imei1_tail,
        'imei2_tail', d.imei2_tail,
        'customer_name', c.name,
        'branch', d.branch,
        'balance', snap.balance,
        'dpd', snap.dpd,
        'overdue_amount', snap.overdue_amount,
        'on_hold', snap.on_hold,
        'active_tier', snap.active_tier,
        'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
        'handover_signed', exists (
          select 1 from public.device_handovers h where h.shop = a.shop and h.loan = a.id
        ),
        'has_partial_notice', snap.has_partial_notice,
        'has_full_advance_notice', snap.has_full_advance_notice,
        'full_notice_ready_at', snap.full_notice_ready_at,
        'latest_heartbeat', (
          select jsonb_build_object(
            'applied_state', hb.applied_state,
            'app_version', hb.app_version,
            'battery_pct', hb.battery_pct,
            'network_type', hb.network_type,
            'recorded_at', hb.recorded_at
          )
          from public.device_heartbeats hb
          where hb.shop = a.shop and hb.loan = a.id
          order by hb.recorded_at desc
          limit 1
        ),
        'latest_location', (
          select jsonb_build_object(
            'lat', loc.lat,
            'lng', loc.lng,
            'accuracy_m', loc.accuracy_m,
            'source', loc.source,
            'recorded_at', loc.recorded_at
          )
          from public.device_locations loc
          where loc.shop = a.shop and loc.loan = a.id
          order by loc.recorded_at desc
          limit 1
        ),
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
