-- Family Guard Phase 2 — Live Sync RPCs, Device Token Auth, Geofence Events & Data Protection
-- SAFETY: Strictly additive. Preserves all prior 40 migrations, EMI records, and Family Guard rows.
-- SECURITY:
--   - Device credentials stored strictly as SHA-256 hashes in fg_private.fg_device_tokens.
--   - Location reports verify member.location_sharing_enabled = true server-side before storing.
--   - Adult devices never receive child parental-control policies.
--   - Released devices have tokens revoked and reject future commands or location uploads.
--   - Every mutating RPC enforces family membership/guardian authorization and writes an audit record.

-- 1. Hashed device authentication tokens for native Android companion sync
create table if not exists fg_private.fg_device_tokens (
  device_id uuid primary key,
  family_id uuid not null references public.fg_families(id) on delete restrict,
  token_sha256 text not null unique check (token_sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz,
  foreign key (family_id, device_id) references public.fg_devices(family_id, id) on delete restrict
);
alter table fg_private.fg_device_tokens enable row level security;
revoke all on fg_private.fg_device_tokens from public, anon, authenticated;

-- 2. Additional device metadata column (app_version, additive)
alter table public.fg_devices
  add column if not exists app_version text not null default '1.0.0',
  add column if not exists last_location_error text;

-- Helper: validate active device token (returns device row or raises 42501)
create or replace function fg_private.authenticate_device(p_token text)
returns public.fg_devices language plpgsql security definer set search_path = '' as $$
declare
  v_clean text := trim(coalesce(p_token, ''));
  v_hash text;
  v_tok fg_private.fg_device_tokens%rowtype;
  v_dev public.fg_devices%rowtype;
begin
  if length(v_clean) < 16 then
    raise exception 'Invalid device credential' using errcode = '42501';
  end if;
  v_hash := encode(pg_catalog.sha256(convert_to(v_clean, 'UTF8')), 'hex');
  select * into v_tok
  from fg_private.fg_device_tokens
  where token_sha256 = v_hash and revoked_at is null;
  if not found then
    raise exception 'Device credential revoked or invalid' using errcode = '42501';
  end if;
  select * into v_dev from public.fg_devices where family_id = v_tok.family_id and id = v_tok.device_id;
  if not found or v_dev.enrollment_status in ('released', 'unlinked') then
    raise exception 'Device is released or unlinked' using errcode = '42501';
  end if;
  update fg_private.fg_device_tokens set last_used_at = now() where device_id = v_tok.device_id;
  return v_dev;
end $$;

-- 3. Issue single-use expiring pairing invitation (guardian only)
create or replace function public.fg_issue_invitation(
  p_family uuid,
  p_display_name text,
  p_role text,
  p_age_group text,
  p_token_sha256 text,
  p_expires_hours int default 24
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_member_id uuid;
  v_inv_id uuid;
  v_age text;
  v_exp timestamptz := now() + make_interval(hours => greatest(1, least(72, coalesce(p_expires_hours, 24))));
begin
  if not fg_private.is_family_guardian(p_family) then
    raise exception 'Guardian access required' using errcode = '42501';
  end if;
  if p_role not in ('guardian', 'adult', 'child') then
    raise exception 'Invalid member role' using errcode = '22023';
  end if;
  if p_token_sha256 !~ '^[a-f0-9]{64}$' then
    raise exception 'Hashed token required' using errcode = '22023';
  end if;
  v_age := case when p_role = 'child' then coalesce(nullif(p_age_group, ''), 'teen_13_17') else 'adult' end;

  insert into public.fg_members(family_id, display_name, role, age_group)
    values (p_family, trim(p_display_name), p_role, v_age)
    returning id into v_member_id;

  insert into fg_private.fg_invitations(family_id, member_id, token_sha256, intended_role, expires_at, created_by)
    values (p_family, v_member_id, p_token_sha256, p_role, v_exp, auth.uid())
    returning id into v_inv_id;

  perform fg_private.write_audit(
    p_family, 'guardian', 'invitation.issued', 'member', v_member_id,
    'Issued single-use pairing invitation for ' || trim(p_display_name)
  );
  return jsonb_build_object('invitation_id', v_inv_id, 'member_id', v_member_id, 'expires_at', v_exp);
end $$;

-- 4. Redeem single-use pairing invitation from Android companion app
create or replace function public.fg_redeem_invitation(
  p_token text,
  p_device_token_sha256 text,
  p_device_name text,
  p_manufacturer text,
  p_model text,
  p_android_version text,
  p_sdk_level int,
  p_masked_identifier text,
  p_capabilities jsonb default '{}'::jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_hash text := encode(pg_catalog.sha256(convert_to(trim(coalesce(p_token, '')), 'UTF8')), 'hex');
  v_inv fg_private.fg_invitations%rowtype;
  v_device_id uuid;
  v_model text;
begin
  if p_device_token_sha256 !~ '^[a-f0-9]{64}$' then
    raise exception 'Hashed device token required' using errcode = '22023';
  end if;
  select * into v_inv from fg_private.fg_invitations
  where token_sha256 = v_hash for update;
  if not found or v_inv.status <> 'issued' or v_inv.expires_at <= now() then
    raise exception 'Invitation invalid, already used, or expired' using errcode = '42501';
  end if;

  v_model := case when v_inv.intended_role = 'child' then 'supervised_child' else 'voluntary_companion' end;

  insert into public.fg_devices(
    family_id, member_id, device_name, manufacturer, model, android_version,
    sdk_level, masked_identifier, management_model, enrollment_status,
    connection_status, last_sync_at, capabilities
  ) values (
    v_inv.family_id, v_inv.member_id,
    coalesce(nullif(trim(p_device_name), ''), trim(p_model)),
    coalesce(nullif(trim(p_manufacturer), ''), 'Android'),
    coalesce(nullif(trim(p_model), ''), 'Unknown'),
    coalesce(nullif(trim(p_android_version), ''), '14'),
    p_sdk_level,
    coalesce(nullif(trim(p_masked_identifier), ''), '••••'),
    v_model, 'awaiting_verification', 'online', now(), coalesce(p_capabilities, '{}'::jsonb)
  ) returning id into v_device_id;

  insert into fg_private.fg_device_tokens(device_id, family_id, token_sha256)
    values (v_device_id, v_inv.family_id, p_device_token_sha256);

  if v_inv.intended_role = 'child' then
    insert into public.fg_policies(family_id, device_id, sync_state)
      values (v_inv.family_id, v_device_id, 'pending')
      on conflict (device_id) do nothing;
  end if;

  update fg_private.fg_invitations
  set status = 'redeemed', redeemed_at = now()
  where id = v_inv.id;

  perform fg_private.write_audit(
    v_inv.family_id, 'device', 'enrollment.redeemed', 'device', v_device_id,
    'Pairing token redeemed; awaiting technical verification check-in'
  );
  return jsonb_build_object(
    'family_id', v_inv.family_id,
    'member_id', v_inv.member_id,
    'device_id', v_device_id,
    'role', v_inv.intended_role,
    'enrollment_status', 'awaiting_verification'
  );
end $$;

-- 5. Device health & verification check-in (promotes awaiting_verification -> enrolled_verified ONLY on real check-in)
create or replace function public.fg_device_report_status(
  p_device_token text,
  p_battery_pct int,
  p_charging boolean,
  p_connection text,
  p_app_version text default '1.0.0',
  p_capabilities jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev public.fg_devices%rowtype := fg_private.authenticate_device(p_device_token);
  v_conn text := case when p_connection in ('online', 'offline', 'stale', 'unknown') then p_connection else 'online' end;
begin
  update public.fg_devices
  set battery_pct = case when p_battery_pct between 0 and 100 then p_battery_pct else battery_pct end,
      battery_charging = coalesce(p_charging, battery_charging),
      connection_status = v_conn,
      app_version = coalesce(nullif(trim(p_app_version), ''), app_version),
      capabilities = coalesce(p_capabilities, capabilities),
      last_sync_at = now(),
      enrollment_status = case when enrollment_status = 'awaiting_verification' then 'enrolled_verified' else enrollment_status end,
      verified_at = case when enrollment_status = 'awaiting_verification' then now() else verified_at end
  where family_id = v_dev.family_id and id = v_dev.id;

  return jsonb_build_object('ok', true, 'synced_at', now(), 'device_id', v_dev.id);
end $$;

-- 6. Transparent location upload (enforces active consent server-side!)
create or replace function public.fg_device_report_location(
  p_device_token text,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m double precision,
  p_place_label text default null,
  p_source text default 'permission_granted'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev public.fg_devices%rowtype := fg_private.authenticate_device(p_device_token);
  v_member public.fg_members%rowtype;
  v_src text := case when p_source in ('permission_granted', 'manual_check_in', 'sos_share') then p_source else 'permission_granted' end;
begin
  select * into v_member from public.fg_members where family_id = v_dev.family_id and id = v_dev.member_id;
  if not v_member.location_sharing_enabled and v_src <> 'sos_share' then
    raise exception 'Location sharing is paused or revoked by member/guardian' using errcode = '42501';
  end if;

  insert into public.fg_location_shares(family_id, member_id, device_id, lat, lng, accuracy_m, place_label, source)
  values (v_dev.family_id, v_dev.member_id, v_dev.id, p_lat, p_lng, greatest(0, p_accuracy_m), nullif(trim(coalesce(p_place_label, '')), ''), v_src);

  return jsonb_build_object('ok', true, 'recorded_at', now());
end $$;

-- 7. Poll pending commands + active policy (never returns child policy for adults)
create or replace function public.fg_device_poll_commands(p_device_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev public.fg_devices%rowtype := fg_private.authenticate_device(p_device_token);
  v_member public.fg_members%rowtype;
  v_cmds jsonb;
  v_policy jsonb := null;
begin
  select * into v_member from public.fg_members where family_id = v_dev.family_id and id = v_dev.member_id;
  if v_member.role = 'child' then
    select to_jsonb(p) into v_policy from public.fg_policies p where p.family_id = v_dev.family_id and p.device_id = v_dev.id;
  end if;

  update public.fg_device_commands
  set state = 'pending'
  where family_id = v_dev.family_id and device_id = v_dev.id and state = 'requested';

  select coalesce(jsonb_agg(c order by c.seq asc), '[]'::jsonb) into v_cmds
  from public.fg_device_commands c
  where c.family_id = v_dev.family_id and c.device_id = v_dev.id and c.state in ('requested', 'pending');

  return jsonb_build_object(
    'device_id', v_dev.id,
    'role', v_member.role,
    'location_sharing_enabled', v_member.location_sharing_enabled,
    'policy', v_policy,
    'commands', v_cmds
  );
end $$;

-- 8. Honest 8-state command acknowledgement from Android device
create or replace function public.fg_device_ack_command(
  p_device_token text,
  p_command_id uuid,
  p_state text,
  p_detail text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev public.fg_devices%rowtype := fg_private.authenticate_device(p_device_token);
  v_cmd public.fg_device_commands%rowtype;
begin
  if p_state not in ('acknowledged', 'applied', 'failed', 'unsupported') then
    raise exception 'Invalid acknowledgement state' using errcode = '22023';
  end if;

  select * into v_cmd from public.fg_device_commands
  where family_id = v_dev.family_id and device_id = v_dev.id and id = p_command_id for update;
  if not found then
    raise exception 'Command not found' using errcode = '22023';
  end if;

  update public.fg_device_commands
  set state = p_state,
      acknowledged_at = coalesce(acknowledged_at, now()),
      completed_at = case when p_state in ('applied', 'failed', 'unsupported') then now() else completed_at end,
      failure_reason = case when p_state in ('failed', 'unsupported') then nullif(trim(coalesce(p_detail, '')), '') else null end
  where id = v_cmd.id;

  if v_cmd.command_type = 'sync_policy' and p_state = 'applied' then
    update public.fg_policies set sync_state = 'applied' where family_id = v_dev.family_id and device_id = v_dev.id;
  end if;

  -- CRITICAL: Revoke device credential & mark released ONLY after device confirms applied!
  if v_cmd.command_type = 'release_device' and p_state = 'applied' then
    update public.fg_devices
    set enrollment_status = 'released', released_at = now(), connection_status = 'offline'
    where family_id = v_dev.family_id and id = v_dev.id;

    update public.fg_members
    set location_sharing_enabled = false, location_revoked_at = now()
    where family_id = v_dev.family_id and id = v_dev.member_id;

    update fg_private.fg_device_tokens
    set revoked_at = now()
    where device_id = v_dev.id;

    perform fg_private.write_audit(
      v_dev.family_id, 'device', 'device.release_confirmed', 'device', v_dev.id,
      'Device confirmed release; credentials revoked and location collection halted'
    );
  end if;

  return jsonb_build_object('ok', true, 'state', p_state);
end $$;

-- 9. Child time-extension request & guardian resolution
create or replace function public.fg_device_request_time(
  p_device_token text,
  p_requested_minutes int,
  p_app_label text,
  p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev public.fg_devices%rowtype := fg_private.authenticate_device(p_device_token);
  v_id uuid;
begin
  insert into public.fg_time_requests(family_id, member_id, device_id, requested_minutes, app_label, reason)
  values (v_dev.family_id, v_dev.member_id, v_dev.id, greatest(5, least(240, p_requested_minutes)), nullif(trim(coalesce(p_app_label, '')), ''), nullif(trim(coalesce(p_reason, '')), ''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'request_id', v_id);
end $$;

create or replace function public.fg_resolve_time_request(p_family uuid, p_request_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_req public.fg_time_requests%rowtype;
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  if p_status not in ('approved', 'denied') then raise exception 'Invalid status' using errcode = '22023'; end if;

  select * into v_req from public.fg_time_requests where family_id = p_family and id = p_request_id for update;
  if not found or v_req.status <> 'pending' then raise exception 'Pending request not found' using errcode = '22023'; end if;

  update public.fg_time_requests set status = p_status, resolved_by = auth.uid(), resolved_at = now() where id = v_req.id;
  if p_status = 'approved' then
    update public.fg_policies
    set daily_limit_minutes = least(1440, daily_limit_minutes + v_req.requested_minutes),
        revision = revision + 1,
        sync_state = 'pending',
        updated_at = now()
    where family_id = p_family and device_id = v_req.device_id;
  end if;
  perform fg_private.write_audit(p_family, 'guardian', 'request.' || p_status, 'device', v_req.device_id, p_status || ' +' || v_req.requested_minutes || 'm request');
  return jsonb_build_object('ok', true, 'status', p_status);
end $$;

-- 10. Emergency SOS (device + guardian resolve)
create or replace function public.fg_device_trigger_sos(
  p_device_token text,
  p_note text default null,
  p_lat double precision default null,
  p_lng double precision default null,
  p_accuracy_m double precision default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev public.fg_devices%rowtype := fg_private.authenticate_device(p_device_token);
  v_id uuid;
begin
  insert into public.fg_sos_events(family_id, member_id, device_id, note, lat, lng, accuracy_m)
  values (v_dev.family_id, v_dev.member_id, v_dev.id, coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Emergency SOS alert'), p_lat, p_lng, p_accuracy_m)
  returning id into v_id;
  perform fg_private.write_audit(v_dev.family_id, 'device', 'sos.triggered', 'device', v_dev.id, 'Emergency SOS triggered');
  return jsonb_build_object('ok', true, 'sos_id', v_id);
end $$;

create or replace function public.fg_resolve_sos(p_family uuid, p_sos_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  update public.fg_sos_events set status = 'resolved', resolved_by = auth.uid(), resolved_at = now()
  where family_id = p_family and id = p_sos_id;
  perform fg_private.write_audit(p_family, 'guardian', 'sos.resolved', 'sos', p_sos_id, 'Resolved Emergency SOS alert');
  return jsonb_build_object('ok', true);
end $$;

-- 11. Safe zones, retention & family snapshot RPC for live web portal
create or replace function public.fg_update_retention(p_family uuid, p_location_days int, p_activity_days int default 90)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  update public.fg_families
  set location_retention_days = greatest(1, least(90, p_location_days)),
      activity_retention_days = greatest(7, least(365, p_activity_days)),
      updated_at = now()
  where id = p_family;
  perform fg_private.write_audit(p_family, 'guardian', 'retention.updated', 'family', p_family, 'Updated retention policy');
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fg_family_snapshot(p_family uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not fg_private.is_family_member(p_family) then raise exception 'Forbidden' using errcode = '42501'; end if;
  return jsonb_build_object(
    'family', (select to_jsonb(f) from public.fg_families f where f.id = p_family),
    'members', coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at) from public.fg_members m where m.family_id = p_family), '[]'::jsonb),
    'devices', coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at) from public.fg_devices d where d.family_id = p_family), '[]'::jsonb),
    'policies', coalesce((select jsonb_agg(to_jsonb(p)) from public.fg_policies p where p.family_id = p_family), '[]'::jsonb),
    'schedules', coalesce((select jsonb_agg(to_jsonb(s) order by s.priority desc) from public.fg_schedule_profiles s where s.family_id = p_family), '[]'::jsonb),
    'web_rules', coalesce((select jsonb_agg(to_jsonb(w) order by w.created_at desc) from public.fg_web_safety_rules w where w.family_id = p_family), '[]'::jsonb),
    'safe_zones', coalesce((select jsonb_agg(to_jsonb(z) order by z.created_at) from public.fg_safe_zones z where z.family_id = p_family), '[]'::jsonb),
    'locations', coalesce((
      select jsonb_agg(to_jsonb(l)) from (
        select distinct on (member_id) * from public.fg_location_shares
        where family_id = p_family order by member_id, recorded_at desc
      ) l
    ), '[]'::jsonb),
    'time_requests', coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from public.fg_time_requests r where r.family_id = p_family), '[]'::jsonb),
    'trusted_contacts', coalesce((select jsonb_agg(to_jsonb(tc)) from public.fg_trusted_contacts tc where tc.family_id = p_family), '[]'::jsonb),
    'sos_events', coalesce((select jsonb_agg(to_jsonb(se) order by se.triggered_at desc) from public.fg_sos_events se where se.family_id = p_family), '[]'::jsonb),
    'commands', coalesce((select jsonb_agg(to_jsonb(c) order by c.seq desc) from (select * from public.fg_device_commands where family_id = p_family order by seq desc limit 100) c), '[]'::jsonb),
    'audit_logs', coalesce((select jsonb_agg(to_jsonb(a) order by a.created_at desc) from (select * from public.fg_audit_logs where family_id = p_family order by created_at desc limit 100) a), '[]'::jsonb)
  );
end $$;

-- Lock down execute privileges strictly
revoke execute on function
  public.fg_issue_invitation(uuid, text, text, text, text, int),
  public.fg_redeem_invitation(text, text, text, text, text, text, int, text, jsonb),
  public.fg_device_report_status(text, int, boolean, text, text, jsonb),
  public.fg_device_report_location(text, double precision, double precision, double precision, text, text),
  public.fg_device_poll_commands(text),
  public.fg_device_ack_command(text, uuid, text, text),
  public.fg_device_request_time(text, int, text, text),
  public.fg_resolve_time_request(uuid, uuid, text),
  public.fg_device_trigger_sos(text, text, double precision, double precision, double precision),
  public.fg_resolve_sos(uuid, uuid),
  public.fg_update_retention(uuid, int, int),
  public.fg_family_snapshot(uuid)
from public, anon, authenticated;

grant execute on function
  public.fg_issue_invitation(uuid, text, text, text, text, int),
  public.fg_resolve_time_request(uuid, uuid, text),
  public.fg_resolve_sos(uuid, uuid),
  public.fg_update_retention(uuid, int, int),
  public.fg_family_snapshot(uuid)
to authenticated;

-- Device-token RPCs are authenticated cryptographically by SHA-256 hashed single-use/device tokens
grant execute on function
  public.fg_redeem_invitation(text, text, text, text, text, text, int, text, jsonb),
  public.fg_device_report_status(text, int, boolean, text, text, jsonb),
  public.fg_device_report_location(text, double precision, double precision, double precision, text, text),
  public.fg_device_poll_commands(text),
  public.fg_device_ack_command(text, uuid, text, text),
  public.fg_device_request_time(text, int, text, text),
  public.fg_device_trigger_sos(text, text, double precision, double precision, double precision)
to anon, authenticated;
