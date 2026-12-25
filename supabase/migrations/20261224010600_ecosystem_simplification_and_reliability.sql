-- EMIGuard Ecosystem Simplification, Safety Guard Corporate Reliability & Authoritative Command Lifecycle
-- Strictly additive / CREATE OR REPLACE only. Preserves all legacy SalesTeam, Safety Guard, and Family Guard data.
-- Family Guard stays deferred from active release scope without dropping fg_* schemas, tables, or historical rows.

-- 1. Authoritative device command lifecycle states & expiration tracking
alter table public.device_commands
  add column if not exists lifecycle_state text not null default 'QUEUED'
    check (lifecycle_state in (
      'REQUESTED', 'AUTHORIZED', 'QUEUED', 'DELIVERED',
      'EXECUTING', 'EXECUTED', 'VERIFIED',
      'DEVICE_OFFLINE', 'EXPIRED', 'UNSUPPORTED', 'FAILED', 'CANCELLED'
    )),
  add column if not exists expires_at timestamptz,
  add column if not exists executing_at timestamptz,
  add column if not exists executed_at timestamptz,
  add column if not exists verified_at timestamptz,
  add column if not exists verification_detail text,
  add column if not exists capability_required text,
  add column if not exists requested_by uuid;

update public.device_commands
set lifecycle_state = case status
      when 'ACKED' then 'VERIFIED'
      when 'FAILED' then 'FAILED'
      when 'DELIVERED' then 'DELIVERED'
      else 'QUEUED'
    end,
    verified_at = case when status = 'ACKED' then coalesce(verified_at, acked_at) else verified_at end,
    expires_at = coalesce(
      expires_at,
      case
        when command_type in ('RING_PHONE', 'STOP_RING', 'LOCATE_DEVICE') then queued_at + interval '15 minutes'
        else queued_at + interval '24 hours'
      end
    )
where expires_at is null
   or (status = 'ACKED' and lifecycle_state = 'QUEUED')
   or (status = 'FAILED' and lifecycle_state = 'QUEUED')
   or (status = 'DELIVERED' and lifecycle_state = 'QUEUED');

create index if not exists device_commands_lifecycle_idx
  on public.device_commands (shop, loan, lifecycle_state, queued_at desc);

-- Automatically assign expiration & synchronize legacy status <-> authoritative lifecycle_state
create or replace function emilock_private.sync_device_command_lifecycle()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.queued_at is null then
    new.queued_at := now();
  end if;
  if new.expires_at is null then
    new.expires_at := case
      when new.command_type in ('RING_PHONE', 'STOP_RING', 'LOCATE_DEVICE')
        then new.queued_at + interval '15 minutes'
      else new.queued_at + interval '24 hours'
    end;
  end if;
  if new.requested_by is null then
    new.requested_by := auth.uid();
  end if;
  if new.capability_required is null then
    new.capability_required := case new.command_type
      when 'FULL_RESTRICT' then 'device_owner_lock_task'
      when 'PARTIAL_RESTRICT' then 'device_owner_app_suspension'
      when 'UNLOCK' then 'device_owner_active'
      when 'RELEASE_DEVICE' then 'device_owner_active'
      when 'WIPE_DEVICE' then 'device_owner_wipe'
      when 'RING_PHONE' then 'notifications_and_audio'
      when 'STOP_RING' then 'notifications_and_audio'
      when 'LOCATE_DEVICE' then 'location_permission_and_recovery_auth'
      else 'basic_sync'
    end;
  end if;

  if tg_op = 'INSERT' then
    if new.lifecycle_state is null or new.lifecycle_state = 'QUEUED' then
      new.lifecycle_state := case new.status
        when 'ACKED' then 'VERIFIED'
        when 'FAILED' then 'FAILED'
        when 'DELIVERED' then 'DELIVERED'
        else 'QUEUED'
      end;
    end if;
  else
    -- Sync status <-> lifecycle_state transitions safely
    if new.lifecycle_state is distinct from old.lifecycle_state then
      if new.lifecycle_state in ('EXECUTED', 'VERIFIED') then
        new.status := 'ACKED';
        new.acked_at := coalesce(new.acked_at, now());
        new.executed_at := coalesce(new.executed_at, now());
        if new.lifecycle_state = 'VERIFIED' then
          new.verified_at := coalesce(new.verified_at, now());
        end if;
      elsif new.lifecycle_state in ('EXPIRED', 'UNSUPPORTED', 'FAILED', 'CANCELLED', 'DEVICE_OFFLINE') then
        new.status := 'FAILED';
      elsif new.lifecycle_state in ('DELIVERED', 'EXECUTING') then
        new.status := 'DELIVERED';
        new.delivered_at := coalesce(new.delivered_at, now());
        if new.lifecycle_state = 'EXECUTING' then
          new.executing_at := coalesce(new.executing_at, now());
        end if;
      end if;
    elsif new.status is distinct from old.status then
      new.lifecycle_state := case new.status
        when 'ACKED' then 'VERIFIED'
        when 'FAILED' then coalesce(nullif(new.lifecycle_state, 'DELIVERED'), 'FAILED')
        when 'DELIVERED' then case when old.lifecycle_state = 'EXECUTING' then 'EXECUTING' else 'DELIVERED' end
        else 'QUEUED'
      end;
      if new.status = 'ACKED' then
        new.executed_at := coalesce(new.executed_at, now());
        new.verified_at := coalesce(new.verified_at, now());
      end if;
    end if;
  end if;

  return new;
end $$;

drop trigger if exists device_commands_lifecycle_sync on public.device_commands;
create trigger device_commands_lifecycle_sync
  before insert or update on public.device_commands
  for each row execute function emilock_private.sync_device_command_lifecycle();

-- 2. Verified per-device OS capabilities readiness table
create table if not exists public.device_capabilities (
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  device_owner_active boolean not null default false,
  lock_task_permitted boolean not null default false,
  wipe_supported boolean not null default false,
  ring_notifications_enabled boolean not null default false,
  ring_alarm_channel_ready boolean not null default false,
  location_permission_granted boolean not null default false,
  location_gps_enabled boolean not null default false,
  location_network_enabled boolean not null default false,
  fcm_token_registered boolean not null default false,
  background_sync_ready boolean not null default false,
  battery_optimization_exempt boolean not null default false,
  amapi_linked boolean not null default false,
  last_probe_error text,
  capability_matrix jsonb not null default '{}'::jsonb,
  verified_at timestamptz not null default now(),
  primary key (shop, loan),
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade,
  foreign key (shop, device) references public.devices(shop, id) on delete cascade
);

create index if not exists device_capabilities_shop_device_idx
  on public.device_capabilities (shop, device);

alter table public.device_capabilities enable row level security;
revoke all on public.device_capabilities from public, anon, authenticated;
grant select on public.device_capabilities to authenticated;

drop policy if exists read_device_capabilities on public.device_capabilities;
create policy read_device_capabilities on public.device_capabilities for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = device_capabilities.shop
      and m.actor = auth.uid()
      and m.role in ('owner', 'cashier')
  ));

create or replace function public.device_report_capabilities_by_token(
  p_agreement uuid,
  p_enrollment_token text,
  p_capabilities jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  has_fcm boolean := false;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  select exists (
    select 1 from emilock_private.push_tokens pt where pt.loan = p_agreement
  ) into has_fcm;

  insert into public.device_capabilities (
    shop, loan, device,
    device_owner_active, lock_task_permitted, wipe_supported,
    ring_notifications_enabled, ring_alarm_channel_ready,
    location_permission_granted, location_gps_enabled, location_network_enabled,
    fcm_token_registered, background_sync_ready, battery_optimization_exempt,
    amapi_linked, last_probe_error, capability_matrix, verified_at
  ) values (
    caller.shop, p_agreement, caller.device,
    coalesce((p_capabilities->>'device_owner_active')::boolean, false),
    coalesce((p_capabilities->>'lock_task_permitted')::boolean, false),
    coalesce((p_capabilities->>'wipe_supported')::boolean, false),
    coalesce((p_capabilities->>'ring_notifications_enabled')::boolean, false),
    coalesce((p_capabilities->>'ring_alarm_channel_ready')::boolean, false),
    coalesce((p_capabilities->>'location_permission_granted')::boolean, false),
    coalesce((p_capabilities->>'location_gps_enabled')::boolean, false),
    coalesce((p_capabilities->>'location_network_enabled')::boolean, false),
    has_fcm or coalesce((p_capabilities->>'fcm_token_registered')::boolean, false),
    coalesce((p_capabilities->>'background_sync_ready')::boolean, false),
    coalesce((p_capabilities->>'battery_optimization_exempt')::boolean, false),
    coalesce((p_capabilities->>'amapi_linked')::boolean, false),
    nullif(left(trim(coalesce(p_capabilities->>'last_probe_error', '')), 240), ''),
    coalesce(p_capabilities->'matrix', p_capabilities, '{}'::jsonb),
    now()
  )
  on conflict (shop, loan) do update set
    device = excluded.device,
    device_owner_active = excluded.device_owner_active,
    lock_task_permitted = excluded.lock_task_permitted,
    wipe_supported = excluded.wipe_supported,
    ring_notifications_enabled = excluded.ring_notifications_enabled,
    ring_alarm_channel_ready = excluded.ring_alarm_channel_ready,
    location_permission_granted = excluded.location_permission_granted,
    location_gps_enabled = excluded.location_gps_enabled,
    location_network_enabled = excluded.location_network_enabled,
    fcm_token_registered = excluded.fcm_token_registered,
    background_sync_ready = excluded.background_sync_ready,
    battery_optimization_exempt = excluded.battery_optimization_exempt,
    amapi_linked = excluded.amapi_linked,
    last_probe_error = excluded.last_probe_error,
    capability_matrix = excluded.capability_matrix,
    verified_at = now();

  return jsonb_build_object('ok', true, 'verified_at', now(), 'fcm_registered', has_fcm);
end $$;

revoke all on function public.device_report_capabilities_by_token(uuid, text, jsonb) from public;
grant execute on function public.device_report_capabilities_by_token(uuid, text, jsonb) to anon, authenticated;

-- 3. Fix assistance guard & corporate recovery location reporting
-- Allow authorized corporate_mdm ring/locate commands even if heartbeat is older than 30 min;
-- queue with explicit expiry and stale/offline marker instead of failing trigger checks.
create or replace function emilock_private.guard_assistance_request()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  shop_mode text;
begin
  if new.action not in ('ring_phone', 'stop_ring', 'locate_device') then
    return new;
  end if;

  select s.management_mode into shop_mode from public.shops s where s.id = new.shop;

  if not exists (
    select 1
    from emilock_private.device_enrollment_tokens t
    join public.agreements a on (a.shop, a.id) = (t.shop, t.loan)
    where t.shop = new.shop and t.loan = new.loan
      and t.revoked_at is null and t.expires_at > now()
      and a.voided_at is null
      and not exists (select 1 from emilock_private.release_receipts r where r.loan = t.loan)
  ) then
    raise exception 'Device has no active enrollment credential' using errcode = '22023';
  end if;

  -- Consumer EMI financing requires a recent check-in; corporate_mdm allows queueing
  -- for recovery even while offline (will transition to EXPIRED if device stays offline).
  if coalesce(shop_mode, 'emi_financing') <> 'corporate_mdm' and not exists (
    select 1 from public.device_heartbeats h
    where h.shop = new.shop and h.loan = new.loan
      and h.recorded_at >= now() - interval '30 minutes'
  ) then
    raise exception 'Device has no recent verified enrollment check-in' using errcode = '22023';
  end if;

  return new;
end $$;

revoke all on function emilock_private.guard_assistance_request() from public, anon, authenticated;

-- Update device_report_location: supports explicit customer consent OR authorized corporate_mdm recovery
alter table public.device_locations
  add column if not exists recovery_purpose text,
  add column if not exists command_id uuid,
  add column if not exists requested_by uuid;

alter table public.device_locations
  drop constraint if exists device_locations_source_check;
alter table public.device_locations
  add constraint device_locations_source_check
  check (source in ('gps', 'network', 'fused', 'manual', 'recovery'));

create or replace function emilock_private.reject_background_location()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1
    from public.shops s
    where s.id = new.shop
      and s.management_mode = 'corporate_mdm'
  ) and (
    new.command_id is not null
    or exists (
      select 1 from public.corporate_recovery_incidents ri
      where ri.shop = new.shop and ri.loan = new.loan and ri.status = 'open'
    )
  ) and nullif(trim(coalesce(new.recovery_purpose, '')), '') is not null then
    return new;
  end if;

  raise exception 'Background location sharing is disabled' using errcode = '42501';
end $$;

revoke all on function emilock_private.reject_background_location() from public, anon, authenticated;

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
  agr_shop_mode text;
  consented timestamptz;
  open_incident record;
  active_locate_cmd record;
begin
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Invalid coordinates' using errcode = '22023';
  end if;
  if p_accuracy_m is not null and p_accuracy_m < 0 then
    raise exception 'Invalid accuracy' using errcode = '22023';
  end if;
  clean_source := case when lower(trim(coalesce(p_source, 'gps'))) in ('gps', 'network', 'fused', 'manual', 'recovery')
    then lower(trim(coalesce(p_source, 'gps'))) else 'gps' end;

  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  select s.management_mode, a.location_consent_at
  into agr_shop_mode, consented
  from public.agreements a
  join public.shops s on s.id = a.shop
  where a.shop = caller.shop and a.id = p_agreement and a.voided_at is null;

  if not found then
    raise exception 'Agreement unavailable' using errcode = '42501';
  end if;

  if agr_shop_mode = 'corporate_mdm' then
    select i.id, i.reason, i.reported_by into open_incident
    from public.corporate_recovery_incidents i
    where i.shop = caller.shop and i.loan = p_agreement and i.status = 'open'
    order by i.reported_at desc limit 1;

    select c.id, c.payload->>'reason' as reason, c.requested_by into active_locate_cmd
    from public.device_commands c
    where c.shop = caller.shop and c.loan = p_agreement and c.command_type = 'LOCATE_DEVICE'
      and c.lifecycle_state in ('QUEUED', 'DELIVERED', 'EXECUTING')
      and coalesce(c.expires_at, c.queued_at + interval '15 minutes') > now()
    order by c.seq desc limit 1;

    if consented is null and open_incident.id is null and active_locate_cmd.id is null then
      raise exception 'Corporate location report requires active recovery incident or locate request' using errcode = '42501';
    end if;

    insert into public.device_locations (
      shop, loan, device, lat, lng, accuracy_m, source,
      recovery_purpose, command_id, requested_by
    ) values (
      caller.shop, p_agreement, caller.device, p_lat, p_lng, p_accuracy_m, clean_source,
      coalesce(active_locate_cmd.reason, open_incident.reason, 'Customer opt-in share'),
      active_locate_cmd.id,
      coalesce(active_locate_cmd.requested_by, open_incident.reported_by)
    );

    perform emilock_private.write_compliance_audit(
      caller.shop, p_agreement, 'device', 'corporate.location_reported',
      null, emilock_private.derive_compliance_state(caller.shop, p_agreement),
      jsonb_build_object(
        'source', clean_source,
        'accuracy_m', p_accuracy_m,
        'command_id', active_locate_cmd.id,
        'incident_id', open_incident.id
      )
    );
  else
    if consented is null then
      raise exception 'Location sharing is disabled (explicit customer opt-in required)' using errcode = '42501';
    end if;
    insert into public.device_locations (shop, loan, device, lat, lng, accuracy_m, source)
    values (caller.shop, p_agreement, caller.device, p_lat, p_lng, p_accuracy_m, clean_source);
  end if;
end $$;

create or replace function public.device_report_location(
  p_agreement uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m real default null,
  p_source text default 'gps',
  p_enrollment_token text default null
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.device_report_location(p_agreement, p_lat, p_lng, p_accuracy_m, p_source, p_enrollment_token);
$$;

-- 4. Update device_poll_commands & add device_report_command_state for real execution verification
create or replace function emilock_private.device_poll_commands(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  rows_json jsonb;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  -- Expire any pending commands whose expiry window elapsed
  update public.device_commands c
  set status = 'FAILED',
      lifecycle_state = 'EXPIRED',
      failed_reason = coalesce(c.failed_reason, 'Command expired before device execution')
  where c.shop = caller.shop and c.loan = p_agreement
    and c.lifecycle_state in ('REQUESTED', 'AUTHORIZED', 'QUEUED', 'DELIVERED', 'EXECUTING')
    and coalesce(c.expires_at, c.queued_at + interval '1 hour') <= now();

  update public.device_control_commands d
  set status = 'cancelled',
      completion_source = 'expired',
      completed_at = now()
  where d.loan = p_agreement and d.shop = caller.shop and d.status = 'pending'
    and exists (
      select 1 from public.device_commands c
      where c.idempotency_key = 'ctrl:' || d.id::text
        and c.lifecycle_state = 'EXPIRED'
    );

  update public.device_commands c
  set status = 'FAILED',
      lifecycle_state = 'CANCELLED',
      failed_reason = coalesce(c.failed_reason, 'Inactive request')
  where c.loan = p_agreement and c.status in ('QUEUED', 'DELIVERED')
    and c.idempotency_key like 'ctrl:%'
    and not exists (
      select 1 from public.device_control_commands d
      where d.shop = c.shop and d.loan = c.loan
        and 'ctrl:' || d.id::text = c.idempotency_key and d.status = 'pending'
    );

  -- Transition QUEUED -> DELIVERED upon verified poll
  update public.device_commands
  set status = 'DELIVERED',
      lifecycle_state = 'DELIVERED',
      delivered_at = coalesce(delivered_at, now())
  where shop = caller.shop and loan = p_agreement
    and status = 'QUEUED'
    and lifecycle_state in ('REQUESTED', 'AUTHORIZED', 'QUEUED');

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'seq', c.seq,
    'idempotency_key', c.idempotency_key,
    'command_type', c.command_type,
    'status', c.status,
    'lifecycle_state', c.lifecycle_state,
    'payload', c.payload,
    'signature_sha256', c.signature_sha256,
    'queued_at', c.queued_at,
    'expires_at', c.expires_at
  ) order by c.seq asc), '[]')
  into rows_json
  from public.device_commands c
  where c.shop = caller.shop and c.loan = p_agreement
    and c.status in ('QUEUED', 'DELIVERED')
    and c.lifecycle_state in ('QUEUED', 'DELIVERED', 'EXECUTING');

  return rows_json;
end $$;

create or replace function emilock_private.device_report_command_state(
  p_agreement uuid,
  p_command_id uuid,
  p_lifecycle_state text,
  p_detail text default null,
  p_enrollment_token text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  cmd_row public.device_commands%rowtype;
  clean_state text := upper(trim(coalesce(p_lifecycle_state, '')));
  clean_detail text := nullif(left(trim(coalesce(p_detail, '')), 500), '');
begin
  if clean_state not in (
    'EXECUTING', 'EXECUTED', 'VERIFIED',
    'DEVICE_OFFLINE', 'EXPIRED', 'UNSUPPORTED', 'FAILED'
  ) then
    raise exception 'Unsupported lifecycle state %', clean_state using errcode = '22023';
  end if;

  if clean_state in ('EXECUTED', 'VERIFIED') then
    perform emilock_private.device_ack_command(p_agreement, p_command_id, 'ACKED', clean_detail, p_enrollment_token);
    update public.device_commands
    set lifecycle_state = clean_state,
        verification_detail = coalesce(clean_detail, verification_detail),
        executed_at = coalesce(executed_at, now()),
        verified_at = case when clean_state = 'VERIFIED' then coalesce(verified_at, now()) else verified_at end
    where id = p_command_id and loan = p_agreement;
    return jsonb_build_object('ok', true, 'lifecycle_state', clean_state);
  end if;

  if clean_state in ('DEVICE_OFFLINE', 'EXPIRED', 'UNSUPPORTED', 'FAILED') then
    perform emilock_private.device_ack_command(
      p_agreement,
      p_command_id,
      'FAILED',
      coalesce(clean_detail, clean_state),
      p_enrollment_token
    );
    update public.device_commands
    set lifecycle_state = clean_state,
        verification_detail = coalesce(clean_detail, verification_detail)
    where id = p_command_id and loan = p_agreement;
    return jsonb_build_object('ok', true, 'lifecycle_state', clean_state);
  end if;

  -- EXECUTING state transition
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);
  update public.device_commands
  set lifecycle_state = 'EXECUTING',
      executing_at = coalesce(executing_at, now()),
      verification_detail = coalesce(clean_detail, verification_detail)
  where shop = caller.shop and loan = p_agreement and id = p_command_id
    and status in ('QUEUED', 'DELIVERED')
  returning * into cmd_row;
  if not found then
    raise exception 'Command not in executable state' using errcode = '22023';
  end if;

  return jsonb_build_object('ok', true, 'lifecycle_state', cmd_row.lifecycle_state);
end $$;

create or replace function public.device_report_command_state(
  p_agreement uuid,
  p_command_id uuid,
  p_lifecycle_state text,
  p_detail text default null,
  p_enrollment_token text default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.device_report_command_state(
    p_agreement, p_command_id, p_lifecycle_state, p_detail, p_enrollment_token
  );
$$;

revoke all on function
  emilock_private.device_report_command_state(uuid, uuid, text, text, text),
  public.device_report_command_state(uuid, uuid, text, text, text)
from public;
grant execute on function public.device_report_command_state(uuid, uuid, text, text, text) to anon, authenticated;

-- Include corporate active lost/recovery status inside borrower_status_by_token so Android shows TheftModeScreen automatically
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
    'asset_ref', upper(left(a.id::text, 8)),
    'enrollment_reference', a.enrollment_reference,
    'enrollment_status', a.enrollment_status,
    'credential_kind', t.credential_kind,
    'credential_expires_at', t.expires_at,
    'management_mode', s.management_mode,
    'employee_code', a.employee_code,
    'department', a.department,
    'shop_name', s.name,
    'shop_address', s.shop_address,
    'shop_phone', s.shop_phone,
    'shop_maps_url', s.shop_maps_url,
    'upi_vpa', s.upi_vpa,
    'gro_name', s.gro_name,
    'gro_email', s.gro_email,
    'gro_phone', s.gro_phone,
    'customer_name', c.name,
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
    'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
    'recovery_active', exists (
      select 1 from public.corporate_recovery_incidents ri
      where ri.shop = a.shop and ri.loan = a.id and ri.status = 'open'
    ),
    'recovery_incident', (
      select jsonb_build_object(
        'id', ri.id,
        'incident_type', ri.incident_type,
        'recovery_message', ri.recovery_message,
        'support_contact', ri.support_contact,
        'reported_at', ri.reported_at
      )
      from public.corporate_recovery_incidents ri
      where ri.shop = a.shop and ri.loan = a.id and ri.status = 'open'
      order by ri.reported_at desc limit 1
    ),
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
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where a.shop = caller.shop and a.id = p_agreement;

  return res;
end $$;

-- 5. Product entitlements & Family Guard explicit deferral registry
create table if not exists corporate_private.product_entitlements (
  company_id uuid primary key references corporate_private.companies(company_id) on delete cascade,
  salesteam_enabled boolean not null default true,
  safety_guard_enabled boolean not null default true,
  family_guard_deferred boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid
);

alter table corporate_private.product_entitlements enable row level security;
revoke all on corporate_private.product_entitlements from public, anon, authenticated;

insert into corporate_private.product_entitlements (company_id)
select company_id from corporate_private.companies
on conflict (company_id) do nothing;

create or replace function public.corporate_set_product_access(
  p_company uuid,
  p_salesteam boolean,
  p_safety_guard boolean,
  p_reason text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() or (auth.jwt()->>'aal') is distinct from 'aal2' then
    raise exception 'Platform Super Admin MFA required' using errcode = '42501';
  end if;
  if coalesce(char_length(btrim(p_reason)), 0) not between 5 and 500 then
    raise exception 'Provide an audit reason (5-500 chars)' using errcode = '22023';
  end if;

  insert into corporate_private.product_entitlements (
    company_id, salesteam_enabled, safety_guard_enabled, family_guard_deferred, updated_at, updated_by
  ) values (
    p_company, p_salesteam, p_safety_guard, true, now(), auth.uid()
  )
  on conflict (company_id) do update set
    salesteam_enabled = excluded.salesteam_enabled,
    safety_guard_enabled = excluded.safety_guard_enabled,
    family_guard_deferred = true,
    updated_at = now(),
    updated_by = auth.uid();

  insert into corporate_private.workspace_activity (company_id, actor_id, resource_id, action)
  values (p_company, auth.uid(), p_company, 'platform.product_entitlements_updated');

  return jsonb_build_object(
    'company_id', p_company,
    'salesteam_enabled', p_salesteam,
    'safety_guard_enabled', p_safety_guard,
    'family_guard_deferred', true
  );
end $$;

revoke all on function public.corporate_set_product_access(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.corporate_set_product_access(uuid, boolean, boolean, text) to authenticated;

-- 6. Unified Corporate Asset Details RPC (single-call backend for Unified Asset Details page)
create or replace function public.corporate_asset_details(
  p_shop uuid,
  p_loan uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  access_role text;
  hb record;
  loc record;
  cap record;
  avail_status text := 'offline';
  res jsonb;
begin
  select m.role into access_role
  from public.members m
  where m.shop = p_shop and m.actor = auth.uid();
  if access_role is null then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select * into hb
  from public.device_heartbeats h
  where h.shop = p_shop and h.loan = p_loan
  order by h.recorded_at desc limit 1;

  if hb.id is not null then
    if hb.recorded_at >= now() - interval '5 minutes' then
      avail_status := 'online';
    elsif hb.recorded_at >= now() - interval '60 minutes' then
      avail_status := 'stale';
    else
      avail_status := 'offline';
    end if;
  end if;

  select * into loc
  from public.device_locations l
  where l.shop = p_shop and l.loan = p_loan
  order by l.recorded_at desc limit 1;

  select * into cap
  from public.device_capabilities dc
  where dc.shop = p_shop and dc.loan = p_loan;

  select jsonb_build_object(
    'loan_id', a.id,
    'asset_ref', upper(left(a.id::text, 8)),
    'shop_id', s.id,
    'company_name', s.name,
    'management_mode', s.management_mode,
    'enrollment_status', a.enrollment_status,
    'enrollment_reference', a.enrollment_reference,
    'device_user', jsonb_build_object(
      'customer_id', c.id,
      'name', c.name,
      'phone_tail', c.phone_tail,
      'employee_code', a.employee_code,
      'department', a.department
    ),
    'device', jsonb_build_object(
      'id', d.id,
      'brand', d.brand,
      'model', d.model,
      'serial_tail', d.serial_tail,
      'imei1_tail', d.imei1_tail,
      'imei2_tail', d.imei2_tail,
      'condition', d.condition,
      'lifecycle_status', d.lifecycle_status,
      'ram_gb', d.ram_gb,
      'storage_gb', d.storage_gb,
      'color', d.color
    ),
    'availability', jsonb_build_object(
      'status', avail_status,
      'last_communication_at', hb.recorded_at,
      'applied_state', hb.applied_state,
      'battery_pct', hb.battery_pct,
      'network_type', hb.network_type,
      'app_version', hb.app_version
    ),
    'latest_health', (
      select to_jsonb(hh) from (
        select manufacturer, model, android_version, security_patch, battery_pct, charging,
               storage_total_mb, storage_available_mb, screen_lock_compliant, encryption_compliant,
               integrity_compromised, confirmed_policy_status, recorded_at
        from public.corporate_device_health_history ch
        where ch.shop = p_shop and ch.loan = p_loan
        order by ch.recorded_at desc limit 1
      ) hh
    ),
    'capabilities', case when cap.loan is null then null else jsonb_build_object(
      'device_owner_active', cap.device_owner_active,
      'lock_task_permitted', cap.lock_task_permitted,
      'wipe_supported', cap.wipe_supported,
      'ring_notifications_enabled', cap.ring_notifications_enabled,
      'ring_alarm_channel_ready', cap.ring_alarm_channel_ready,
      'location_permission_granted', cap.location_permission_granted,
      'location_gps_enabled', cap.location_gps_enabled,
      'location_network_enabled', cap.location_network_enabled,
      'fcm_token_registered', cap.fcm_token_registered,
      'background_sync_ready', cap.background_sync_ready,
      'battery_optimization_exempt', cap.battery_optimization_exempt,
      'amapi_linked', cap.amapi_linked,
      'last_probe_error', cap.last_probe_error,
      'verified_at', cap.verified_at
    ) end,
    'latest_location', case when loc.id is null then null else jsonb_build_object(
      'id', loc.id,
      'lat', loc.lat,
      'lng', loc.lng,
      'accuracy_m', loc.accuracy_m,
      'source', loc.source,
      'recorded_at', loc.recorded_at,
      'age_seconds', greatest(0, floor(extract(epoch from (now() - loc.recorded_at)))::bigint),
      'is_fresh', loc.recorded_at >= now() - interval '5 minutes',
      'recovery_purpose', loc.recovery_purpose,
      'command_id', loc.command_id
    ) end,
    'recovery_incidents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ri.id, 'incident_type', ri.incident_type, 'status', ri.status,
        'reason', ri.reason, 'recovery_message', ri.recovery_message,
        'support_contact', ri.support_contact, 'reported_at', ri.reported_at,
        'resolved_at', ri.resolved_at, 'resolution_note', ri.resolution_note
      ) order by ri.reported_at desc)
      from public.corporate_recovery_incidents ri
      where ri.shop = p_shop and ri.loan = p_loan
    ), '[]'),
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', da.id, 'employee_id', da.employee_id,
        'employee_name', ce.name, 'employee_code', ce.employee_code,
        'department', ce.department, 'assigned_at', da.assigned_at,
        'returned_at', da.returned_at, 'note', da.note
      ) order by da.assigned_at desc)
      from public.corporate_device_assignments da
      join public.corporate_employees ce on ce.shop = da.shop and ce.id = da.employee_id
      where da.shop = p_shop and da.loan = p_loan
    ), '[]'),
    'commands', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', cmd.id, 'command_type', cmd.command_type, 'status', cmd.status,
        'lifecycle_state', cmd.lifecycle_state, 'queued_at', cmd.queued_at,
        'delivered_at', cmd.delivered_at, 'executing_at', cmd.executing_at,
        'executed_at', cmd.executed_at, 'verified_at', cmd.verified_at,
        'expires_at', cmd.expires_at, 'failed_reason', cmd.failed_reason,
        'verification_detail', cmd.verification_detail,
        'capability_required', cmd.capability_required
      ) order by cmd.seq desc)
      from (
        select * from public.device_commands
        where shop = p_shop and loan = p_loan
        order by seq desc limit 30
      ) cmd
    ), '[]'),
    'audit_history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', ca.id, 'actor_role', ca.actor_role, 'action', ca.event_type,
        'from_state', ca.from_state, 'to_state', ca.to_state,
        'detail', ca.details, 'created_at', ca.recorded_at
      ) order by ca.seq desc)
      from (
        select * from public.compliance_audit_logs
        where shop = p_shop and loan = p_loan
        order by seq desc limit 40
      ) ca
    ), '[]')
  ) into res
  from public.agreements a
  join public.shops s on s.id = a.shop
  join public.customers c on c.shop = a.shop and c.id = a.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  where a.shop = p_shop and a.id = p_loan;

  if res is null then
    raise exception 'Corporate asset unavailable' using errcode = '42501';
  end if;
  return res;
end $$;

revoke all on function public.corporate_asset_details(uuid, uuid) from public, anon;
grant execute on function public.corporate_asset_details(uuid, uuid) to authenticated;
