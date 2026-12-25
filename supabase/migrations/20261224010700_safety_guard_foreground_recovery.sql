-- Corporate location waits for explicit local interaction and expires independently of device polling.
alter table public.device_commands
  drop constraint if exists device_commands_lifecycle_state_check;
alter table public.device_commands
  add constraint device_commands_lifecycle_state_check check (lifecycle_state in (
    'REQUESTED', 'AUTHORIZED', 'QUEUED', 'DELIVERED', 'EXECUTING', 'EXECUTED', 'VERIFIED',
    'DEVICE_OFFLINE', 'EXPIRED', 'UNSUPPORTED', 'FAILED', 'CANCELLED', 'USER_INTERACTION_REQUIRED'
  ));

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
    and c.lifecycle_state in ('REQUESTED', 'AUTHORIZED', 'QUEUED', 'DELIVERED', 'EXECUTING', 'USER_INTERACTION_REQUIRED')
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

-- Finalize the exact request and its location in the same transaction. A null
-- fix validates the request before the handset asks Android for a location.
create function public.device_submit_recovery_location(
  p_agreement uuid,
  p_command_id uuid,
  p_enrollment_token text,
  p_fix jsonb default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  cmd public.device_commands%rowtype;
  lat double precision;
  lng double precision;
  accuracy real;
  source text;
  captured_at timestamptz;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);
  perform 1 from public.agreements a
    join public.shops s on s.id = a.shop
    where a.shop = caller.shop and a.id = p_agreement and a.device = caller.device
      and a.voided_at is null and s.management_mode = 'corporate_mdm'
    for update of a;
  if not found then raise exception 'Corporate asset unavailable' using errcode = '42501'; end if;
  perform 1 from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  select * into cmd from public.device_commands c
    where c.shop = caller.shop and c.loan = p_agreement and c.device = caller.device
      and c.id = p_command_id and c.command_type = 'LOCATE_DEVICE'
    for update;
  if not found then raise exception 'Location request unavailable' using errcode = '22023'; end if;
  if p_fix is not null and cmd.lifecycle_state = 'VERIFIED' and exists (
    select 1 from public.device_locations l where l.shop = caller.shop and l.loan = p_agreement
      and l.command_id = p_command_id
  ) then
    return;
  end if;
  if cmd.lifecycle_state <> 'USER_INTERACTION_REQUIRED' or cmd.expires_at <= clock_timestamp()
     or nullif(trim(cmd.payload->>'reason'), '') is null
     or not exists (
       select 1 from public.device_control_commands d
       where d.shop = caller.shop and d.loan = p_agreement and d.action = 'locate_device'
         and 'ctrl:' || d.id::text = cmd.idempotency_key and d.status = 'pending'
     ) then
    raise exception 'Location request expired or inactive' using errcode = '22023';
  end if;
  if p_fix is null then return; end if;

  lat := (p_fix->>'lat')::double precision;
  lng := (p_fix->>'lng')::double precision;
  accuracy := (p_fix->>'accuracy_m')::real;
  source := p_fix->>'source';
  captured_at := (p_fix->>'captured_at')::timestamptz;
  if lat is null or lat not between -90 and 90 or lng is null or lng not between -180 and 180
     or accuracy < 0 or accuracy >= 'Infinity'::real
     or source is null or source not in ('gps', 'network', 'fused')
     or captured_at is null or captured_at < greatest(cmd.queued_at - interval '10 seconds', clock_timestamp() - interval '90 seconds')
     or captured_at > clock_timestamp() + interval '10 seconds' then
    raise exception 'Invalid or stale location fix' using errcode = '22023';
  end if;

  insert into public.device_locations (
    shop, loan, device, lat, lng, accuracy_m, source, recorded_at, recovery_purpose, command_id, requested_by
  ) values (
    caller.shop, p_agreement, caller.device, lat, lng, accuracy, source, captured_at,
    cmd.payload->>'reason', p_command_id, cmd.requested_by
  );
  perform emilock_private.device_ack_command(
    p_agreement, p_command_id, 'ACKED', null, p_enrollment_token
  );
  update public.device_commands set verification_detail = 'Company recovery location received'
    where id = p_command_id;
  perform emilock_private.write_compliance_audit(
    caller.shop, p_agreement, 'device', 'corporate.location_reported', null,
    emilock_private.derive_compliance_state(caller.shop, p_agreement),
    jsonb_build_object('command_id', p_command_id, 'source', source, 'accuracy_m', accuracy)
  );
end $$;

revoke all on function public.device_submit_recovery_location(uuid, uuid, text, jsonb) from public;
grant execute on function public.device_submit_recovery_location(uuid, uuid, text, jsonb) to anon, authenticated;

-- The legacy upload RPC cannot attach an unbound provider fix to a recovery incident.
create or replace function emilock_private.reject_background_location()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.source = 'manual' and exists (
    select 1 from public.agreements a where a.shop = new.shop and a.id = new.loan
      and a.device = new.device and a.voided_at is null and a.location_consent_at is not null
  ) then
    new.command_id := null;
    new.requested_by := null;
    new.recovery_purpose := null;
    return new;
  end if;
  if exists (
    select 1 from public.device_commands c join public.shops s on s.id = c.shop
    where c.shop = new.shop and c.loan = new.loan and c.device = new.device
      and c.id = new.command_id and c.command_type = 'LOCATE_DEVICE'
      and c.lifecycle_state = 'USER_INTERACTION_REQUIRED' and s.management_mode = 'corporate_mdm'
      and c.expires_at > clock_timestamp()
      and new.source in ('gps', 'network', 'fused')
      and nullif(trim(new.recovery_purpose), '') is not null
  ) then return new; end if;

  raise exception 'Background location sharing is disabled' using errcode = '42501';
end $$;

create function emilock_private.require_corporate_location_evidence()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.command_type = 'LOCATE_DEVICE' and new.status = 'ACKED' and old.status <> 'ACKED'
    and exists (select 1 from public.shops s where s.id = new.shop and s.management_mode = 'corporate_mdm')
    and not exists (
      select 1 from public.device_locations l where l.shop = new.shop and l.loan = new.loan
        and l.device = new.device and l.command_id = new.id
    ) then
    raise exception 'Location confirmation requires the matching foreground location fix' using errcode = '22023';
  end if;
  return new;
end $$;

revoke all on function emilock_private.require_corporate_location_evidence() from public, anon, authenticated;
create trigger require_corporate_location_evidence before update on public.device_commands
  for each row execute function emilock_private.require_corporate_location_evidence();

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
    'EXECUTING', 'EXECUTED', 'VERIFIED', 'USER_INTERACTION_REQUIRED',
    'DEVICE_OFFLINE', 'EXPIRED', 'UNSUPPORTED', 'FAILED'
  ) then
    raise exception 'Unsupported lifecycle state %', clean_state using errcode = '22023';
  end if;

  if clean_state in ('EXECUTED', 'VERIFIED') then
    if clean_state = 'EXECUTED' then
      select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);
      perform 1 from public.agreements a where a.shop = caller.shop and a.id = p_agreement for update;
      select * into cmd_row from public.device_commands c
        where c.shop = caller.shop and c.loan = p_agreement and c.device = caller.device and c.id = p_command_id
        for update;
      if cmd_row.lifecycle_state = 'VERIFIED' then
        return jsonb_build_object('ok', true, 'lifecycle_state', 'VERIFIED');
      end if;
    end if;
    perform emilock_private.device_ack_command(p_agreement, p_command_id, 'ACKED', clean_detail, p_enrollment_token);
    update public.device_commands
    set lifecycle_state = clean_state,
        verification_detail = coalesce(clean_detail, verification_detail),
        executed_at = coalesce(executed_at, now()),
        verified_at = case when clean_state = 'VERIFIED' then coalesce(verified_at, now()) end
    where id = p_command_id and loan = p_agreement
      and lifecycle_state not in ('EXPIRED', 'CANCELLED', 'UNSUPPORTED', 'DEVICE_OFFLINE');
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
    where id = p_command_id and loan = p_agreement
      and lifecycle_state not in ('EXPIRED', 'CANCELLED', 'UNSUPPORTED', 'DEVICE_OFFLINE');
    return jsonb_build_object('ok', true, 'lifecycle_state', clean_state);
  end if;

  -- Require a current, device-scoped delivery before Android performs a side effect.
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);
  update public.device_commands
  set lifecycle_state = clean_state,
      executing_at = coalesce(executing_at, now()),
      verification_detail = coalesce(clean_detail, verification_detail)
  where shop = caller.shop and loan = p_agreement and id = p_command_id
    and device = caller.device and status = 'DELIVERED'
    and lifecycle_state in ('DELIVERED', 'EXECUTING')
    and expires_at > clock_timestamp()
    and (clean_state = 'EXECUTING' or
         (command_type = 'LOCATE_DEVICE' and lifecycle_state = 'EXECUTING'))
    and (idempotency_key not like 'ctrl:%' or exists (
      select 1 from public.device_control_commands d
      where d.shop = caller.shop and d.loan = p_agreement
        and 'ctrl:' || d.id::text = idempotency_key and d.status = 'pending'
    ))
  returning * into cmd_row;
  if not found then
    raise exception 'Command not in executable state' using errcode = '22023';
  end if;

  return jsonb_build_object('ok', true, 'lifecycle_state', cmd_row.lifecycle_state);
end $$;


-- Read-only projection reports timeouts even if the device never checks in.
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
  where l.shop = p_shop and l.loan = p_loan and access_role in ('owner', 'cashier')
  order by l.recorded_at desc limit 1;

  select * into cap
  from public.device_capabilities dc
  where dc.shop = p_shop and dc.loan = p_loan;

  select jsonb_build_object(
    'loan_id', a.id,
    'asset_ref', upper(left(a.id::text, 8)),
    'shop_id', s.id,
    'company_name', s.name,
    'branch', d.branch,
    'management_mode', s.management_mode,
    'enrollment_status', a.enrollment_status,
    'release_status', a.release_status,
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
    'latest_push', case when access_role = 'owner' and auth.jwt()->>'aal' = 'aal2' then (
      select to_jsonb(p) from (
        select state, requested, accepted_at, synced_at, error_code
        from emilock_private.push_jobs j where j.shop = p_shop and j.loan = p_loan
        order by j.requested desc limit 1
      ) p
    ) end,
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
      'command_id', loc.command_id,
      'requested_by', loc.requested_by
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
        'lifecycle_state', case
          when cmd.lifecycle_state in ('REQUESTED','AUTHORIZED','QUEUED','DELIVERED','EXECUTING','USER_INTERACTION_REQUIRED')
               and cmd.expires_at <= now() then 'EXPIRED'
          when cmd.lifecycle_state in ('REQUESTED','AUTHORIZED','QUEUED','DELIVERED','EXECUTING','USER_INTERACTION_REQUIRED')
               and cmd.idempotency_key like 'ctrl:%' and not exists (
                 select 1 from public.device_control_commands dc where dc.shop = p_shop and dc.loan = p_loan
                   and 'ctrl:' || dc.id::text = cmd.idempotency_key and dc.status = 'pending'
               ) then 'CANCELLED'
          else cmd.lifecycle_state end,
        'queued_at', cmd.queued_at, 'requested_by', cmd.requested_by,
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
  where a.shop = p_shop and a.id = p_loan and s.management_mode = 'corporate_mdm';

  if res is null then
    raise exception 'Corporate asset unavailable' using errcode = '42501';
  end if;
  return res;
end $$;

revoke all on function public.corporate_asset_details(uuid, uuid) from public, anon;
grant execute on function public.corporate_asset_details(uuid, uuid) to authenticated;

-- Hosted installations persist deadlines even when no device polls. Limit each
-- pass so a large offline fleet does not monopolize the command tables.
create function emilock_private.expire_corporate_commands()
returns integer language plpgsql set search_path = '' as $$
declare
  affected integer;
begin
  with due as (
    select c.id from public.device_commands c
      join public.shops s on s.id = c.shop
      where s.management_mode = 'corporate_mdm' and c.expires_at <= now()
        and c.lifecycle_state in ('REQUESTED','AUTHORIZED','QUEUED','DELIVERED','EXECUTING','USER_INTERACTION_REQUIRED')
      order by c.expires_at limit 500 for update of c skip locked
  ), expired as (
    update public.device_commands c set status = 'FAILED', lifecycle_state = 'EXPIRED',
      failed_reason = 'Device did not complete the request before expiry'
    from due where c.id = due.id
    returning c.shop, c.loan, c.idempotency_key
  ), cancelled as (
    update public.device_control_commands d set status = 'cancelled', completion_source = 'expired', completed_at = now()
      from expired e where d.shop = e.shop and d.loan = e.loan
        and 'ctrl:' || d.id::text = e.idempotency_key and d.status = 'pending'
    returning d.id
  )
  select count(*) into affected from expired;
  return affected;
end $$;

revoke all on function emilock_private.expire_corporate_commands() from public, anon, authenticated;

do $schedule$
begin
  if to_regclass('cron.job') is not null then
    perform cron.schedule('safety-guard-command-expiration', '* * * * *',
      'select emilock_private.expire_corporate_commands()');
  end if;
end $schedule$;
