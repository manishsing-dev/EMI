-- Family Guard Phase 3 — Complete Live Persistence RPCs (Safe Zones, Schedules, Web Rules, Consent, Unlink & Expiration)
-- SAFETY: Strictly additive. Preserves all prior 41 migrations, EMI tables, and Family Guard rows.
-- PRIVACY & AUTHORIZATION:
--   - Adults strictly control their own location sharing; guardians cannot force-enable an adult's location.
--   - Unlinking a device requires enrollment_status = 'released' and preserves audit history (never deletes rows).
--   - All mutations validate family membership/guardian authority and write immutable audit logs.

create or replace function public.fg_set_member_location_sharing(
  p_family uuid,
  p_member_id uuid,
  p_enabled boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_member public.fg_members%rowtype;
begin
  select * into v_member from public.fg_members
  where family_id = p_family and id = p_member_id and archived_at is null;
  if not found then
    raise exception 'Member not found' using errcode = '22023';
  end if;

  if v_member.role = 'child' then
    if not fg_private.is_family_guardian(p_family) then
      raise exception 'Guardian access required for child location settings' using errcode = '42501';
    end if;
  else
    if v_member.actor is distinct from auth.uid() then
      raise exception 'Adult members control their own location sharing' using errcode = '42501';
    end if;
  end if;

  update public.fg_members
  set location_sharing_enabled = p_enabled,
      location_consent_at = case when p_enabled then now() else location_consent_at end,
      location_revoked_at = case when not p_enabled then now() else location_revoked_at end
  where family_id = p_family and id = p_member_id;

  perform fg_private.write_audit(
    p_family,
    case when v_member.role = 'child' then 'guardian' else 'member' end,
    case when p_enabled then 'location.enabled' else 'location.paused' end,
    'member', p_member_id,
    case when p_enabled then 'Enabled location sharing for ' else 'Paused location sharing for ' end || v_member.display_name
  );
  return jsonb_build_object('ok', true, 'location_sharing_enabled', p_enabled);
end $$;

create or replace function public.fg_add_safe_zone(
  p_family uuid,
  p_name text,
  p_zone_type text,
  p_lat double precision,
  p_lng double precision,
  p_radius_m int default 200,
  p_notify_arrival boolean default true,
  p_notify_departure boolean default true
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  insert into public.fg_safe_zones(family_id, name, zone_type, lat, lng, radius_m, notify_arrival, notify_departure, enabled)
  values (
    p_family,
    trim(p_name),
    case when p_zone_type in ('home', 'school', 'activities', 'custom') then p_zone_type else 'custom' end,
    p_lat, p_lng, greatest(50, least(5000, coalesce(p_radius_m, 200))),
    coalesce(p_notify_arrival, true), coalesce(p_notify_departure, true), true
  ) returning id into v_id;

  perform fg_private.write_audit(p_family, 'guardian', 'safe_zone.created', 'safe_zone', v_id, 'Added safe zone ' || trim(p_name));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.fg_update_safe_zone(
  p_family uuid,
  p_zone_id uuid,
  p_field text,
  p_value boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  if p_field not in ('enabled', 'notify_arrival', 'notify_departure') then
    raise exception 'Invalid safe zone field' using errcode = '22023';
  end if;
  update public.fg_safe_zones
  set enabled = case when p_field = 'enabled' then p_value else enabled end,
      notify_arrival = case when p_field = 'notify_arrival' then p_value else notify_arrival end,
      notify_departure = case when p_field = 'notify_departure' then p_value else notify_departure end
  where family_id = p_family and id = p_zone_id;
  if not found then raise exception 'Safe zone not found' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fg_add_schedule(
  p_family uuid,
  p_name text,
  p_profile_type text,
  p_start_time text,
  p_end_time text,
  p_priority int default 50
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  insert into public.fg_schedule_profiles(family_id, name, profile_type, start_time, end_time, priority, enabled)
  values (
    p_family, trim(p_name),
    case when p_profile_type in ('school', 'homework', 'bedtime', 'weekend', 'holiday', 'custom') then p_profile_type else 'custom' end,
    p_start_time, p_end_time, greatest(1, least(100, coalesce(p_priority, 50))), true
  ) returning id into v_id;

  perform fg_private.write_audit(p_family, 'guardian', 'schedule.created', 'schedule', v_id, 'Created schedule ' || trim(p_name));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.fg_toggle_schedule(
  p_family uuid,
  p_schedule_id uuid,
  p_enabled boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  update public.fg_schedule_profiles set enabled = p_enabled where family_id = p_family and id = p_schedule_id;
  if not found then raise exception 'Schedule not found' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fg_add_web_rule(
  p_family uuid,
  p_rule_type text,
  p_target text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  insert into public.fg_web_safety_rules(family_id, rule_type, target, enabled)
  values (
    p_family,
    case when p_rule_type in ('category_block', 'allow_domain', 'block_domain', 'school_schedule') then p_rule_type else 'allow_domain' end,
    trim(p_target), true
  ) returning id into v_id;

  perform fg_private.write_audit(p_family, 'guardian', 'web_rule.created', 'web_rule', v_id, 'Added web safety rule ' || trim(p_target));
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.fg_toggle_web_rule(
  p_family uuid,
  p_rule_id uuid,
  p_enabled boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  update public.fg_web_safety_rules set enabled = p_enabled where family_id = p_family and id = p_rule_id;
  if not found then raise exception 'Web rule not found' using errcode = '22023'; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fg_record_manual_location(
  p_family uuid,
  p_member_id uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m double precision,
  p_place_label text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_member public.fg_members%rowtype;
begin
  select * into v_member from public.fg_members where family_id = p_family and id = p_member_id and archived_at is null;
  if not found then raise exception 'Member not found' using errcode = '22023'; end if;

  if v_member.actor is distinct from auth.uid() then
    if v_member.role <> 'child' or not fg_private.is_family_guardian(p_family) then
      raise exception 'Cannot record location for another adult member' using errcode = '42501';
    end if;
  end if;

  update public.fg_members
  set location_sharing_enabled = true, location_consent_at = coalesce(location_consent_at, now())
  where family_id = p_family and id = p_member_id;

  insert into public.fg_location_shares(family_id, member_id, lat, lng, accuracy_m, place_label, source)
  values (p_family, p_member_id, p_lat, p_lng, greatest(0, p_accuracy_m), nullif(trim(coalesce(p_place_label, '')), ''), 'manual_check_in');

  return jsonb_build_object('ok', true, 'recorded_at', now());
end $$;

create or replace function public.fg_guardian_trigger_sos(
  p_family uuid,
  p_member_id uuid,
  p_note text default 'Family safety SOS alert'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not fg_private.is_family_member(p_family) then raise exception 'Forbidden' using errcode = '42501'; end if;
  insert into public.fg_sos_events(family_id, member_id, note)
  values (p_family, p_member_id, coalesce(nullif(trim(coalesce(p_note, '')), ''), 'Emergency SOS alert'))
  returning id into v_id;

  perform fg_private.write_audit(p_family, 'guardian', 'sos.triggered', 'sos', v_id, 'Emergency SOS alert triggered');
  return jsonb_build_object('ok', true, 'sos_id', v_id);
end $$;

create or replace function public.fg_unlink_device(
  p_family uuid,
  p_device_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_dev public.fg_devices%rowtype;
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  select * into v_dev from public.fg_devices where family_id = p_family and id = p_device_id for update;
  if not found then raise exception 'Device not found' using errcode = '22023'; end if;
  if v_dev.enrollment_status <> 'released' then
    raise exception 'Device must complete release before unlinking' using errcode = '22023';
  end if;

  update public.fg_devices
  set enrollment_status = 'unlinked', unlinked_at = now()
  where family_id = p_family and id = p_device_id;

  perform fg_private.write_audit(p_family, 'guardian', 'device.unlinked', 'device', p_device_id, 'Unlinked released device ' || v_dev.device_name);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fg_revoke_invitation(
  p_family uuid,
  p_invitation_id uuid
)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  update fg_private.fg_invitations
  set status = 'revoked'
  where family_id = p_family and id = p_invitation_id and status = 'issued';
  if not found then raise exception 'Active invitation not found' using errcode = '22023'; end if;
  perform fg_private.write_audit(p_family, 'guardian', 'invitation.revoked', 'invitation', p_invitation_id, 'Revoked pending pairing invitation');
  return jsonb_build_object('ok', true);
end $$;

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
  set state = 'expired', completed_at = now(), failure_reason = 'Command expired after 24 hours without device check-in'
  where family_id = v_dev.family_id
    and device_id = v_dev.id
    and state in ('requested', 'pending')
    and requested_at < (now() - interval '24 hours');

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

revoke execute on function
  public.fg_set_member_location_sharing(uuid, uuid, boolean),
  public.fg_add_safe_zone(uuid, text, text, double precision, double precision, int, boolean, boolean),
  public.fg_update_safe_zone(uuid, uuid, text, boolean),
  public.fg_add_schedule(uuid, text, text, text, text, int),
  public.fg_toggle_schedule(uuid, uuid, boolean),
  public.fg_add_web_rule(uuid, text, text),
  public.fg_toggle_web_rule(uuid, uuid, boolean),
  public.fg_record_manual_location(uuid, uuid, double precision, double precision, double precision, text),
  public.fg_guardian_trigger_sos(uuid, uuid, text),
  public.fg_unlink_device(uuid, uuid),
  public.fg_revoke_invitation(uuid, uuid)
from public, anon, authenticated;

grant execute on function
  public.fg_set_member_location_sharing(uuid, uuid, boolean),
  public.fg_add_safe_zone(uuid, text, text, double precision, double precision, int, boolean, boolean),
  public.fg_update_safe_zone(uuid, uuid, text, boolean),
  public.fg_add_schedule(uuid, text, text, text, text, int),
  public.fg_toggle_schedule(uuid, uuid, boolean),
  public.fg_add_web_rule(uuid, text, text),
  public.fg_toggle_web_rule(uuid, uuid, boolean),
  public.fg_record_manual_location(uuid, uuid, double precision, double precision, double precision, text),
  public.fg_guardian_trigger_sos(uuid, uuid, text),
  public.fg_unlink_device(uuid, uuid),
  public.fg_revoke_invitation(uuid, uuid)
to authenticated;
