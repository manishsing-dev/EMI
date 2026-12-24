-- Family Guard — Standalone Parental Safety, Family Location & Device Management Schema
-- SAFETY: Strictly additive. Preserves all existing tables, records, and prior migrations untouched.
-- PRIVACY & ISOLATION: Every family-scoped table enforces Row-Level Security via fg_members.
--   - Adults cannot receive supervised child parental-control policies.
--   - Adults control their own location-sharing preference.
--   - Enrollment tokens are stored strictly as SHA-256 hashes (never plaintext).
--   - Essential emergency communications are never disabled by policy.
--   - Command states distinguish requested/pending from acknowledged/applied/failed/unsupported.

create schema if not exists fg_private;
revoke all on schema fg_private from public, anon, authenticated;

-- 1. Families
create table if not exists public.fg_families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 80),
  created_by uuid not null default auth.uid(),
  timezone text not null default 'Asia/Kolkata',
  location_retention_days int not null default 14 check (location_retention_days between 1 and 90),
  activity_retention_days int not null default 90 check (activity_retention_days between 7 and 365),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Family Members (strict separation of guardians, adults, and supervised children)
create table if not exists public.fg_members (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  actor uuid,
  display_name text not null check (length(trim(display_name)) between 1 and 80),
  role text not null check (role in ('primary_guardian', 'guardian', 'adult', 'child')),
  age_group text not null default 'adult' check (age_group in ('under_13', 'teen_13_17', 'adult')),
  contact_tail text check (contact_tail is null or length(contact_tail) <= 8),
  photo_url text,
  location_sharing_enabled boolean not null default false,
  location_consent_at timestamptz,
  location_revoked_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  constraint fg_adult_age_check check (
    (role = 'child' and age_group in ('under_13', 'teen_13_17'))
    or (role in ('primary_guardian', 'guardian', 'adult') and age_group = 'adult')
  )
);
create index if not exists fg_members_actor_idx on public.fg_members(actor) where actor is not null;
create index if not exists fg_members_family_idx on public.fg_members(family_id, archived_at);

-- 3. Connected Devices (separate voluntary adult vs supervised child enrollment models)
create table if not exists public.fg_devices (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  member_id uuid not null,
  device_name text not null check (length(trim(device_name)) between 1 and 80),
  manufacturer text not null default 'Android',
  model text not null default 'Unknown',
  android_version text not null default '14',
  sdk_level int check (sdk_level is null or sdk_level between 26 and 40),
  masked_identifier text not null default '••••',
  management_model text not null check (management_model in ('voluntary_companion', 'supervised_child', 'work_profile')),
  enrollment_status text not null default 'invitation_pending' check (enrollment_status in (
    'not_enrolled',
    'invitation_pending',
    'awaiting_consent',
    'awaiting_verification',
    'enrolled_verified',
    'enrollment_failed',
    'release_pending',
    'released',
    'unlinked'
  )),
  connection_status text not null default 'offline' check (connection_status in ('online', 'offline', 'stale', 'unknown')),
  battery_pct int check (battery_pct is null or battery_pct between 0 and 100),
  battery_charging boolean not null default false,
  last_sync_at timestamptz,
  verified_at timestamptz,
  released_at timestamptz,
  unlinked_at timestamptz,
  capabilities jsonb not null default '{"screen_time": false, "app_limits": false, "web_safety": false, "location": true, "ring": true, "camera_policy": false}'::jsonb,
  created_at timestamptz not null default now(),
  unique (family_id, id),
  foreign key (family_id, member_id) references public.fg_members(family_id, id) on delete restrict
);
create index if not exists fg_devices_family_idx on public.fg_devices(family_id, member_id);

-- 4. Single-use expiring pairing invitations (SHA-256 hashed tokens only)
create table if not exists fg_private.fg_invitations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  member_id uuid not null,
  token_sha256 text not null unique check (token_sha256 ~ '^[a-f0-9]{64}$'),
  intended_role text not null check (intended_role in ('guardian', 'adult', 'child')),
  consent_notice_version text not null default 'FG-CONSENT-v1',
  status text not null default 'issued' check (status in ('issued', 'redeemed', 'expired', 'revoked')),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  redeemed_at timestamptz,
  foreign key (family_id, member_id) references public.fg_members(family_id, id) on delete restrict
);
alter table fg_private.fg_invitations enable row level security;
revoke all on fg_private.fg_invitations from public, anon, authenticated;

-- 5. Safe Zones & Transparent Location Shares
create table if not exists public.fg_safe_zones (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 60),
  zone_type text not null default 'custom' check (zone_type in ('home', 'school', 'activities', 'custom')),
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  radius_m int not null default 200 check (radius_m between 50 and 5000),
  notify_arrival boolean not null default true,
  notify_departure boolean not null default true,
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.fg_location_shares (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  member_id uuid not null,
  device_id uuid,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy_m double precision not null check (accuracy_m >= 0),
  place_label text,
  source text not null default 'permission_granted' check (source in ('permission_granted', 'manual_check_in', 'sos_share')),
  recorded_at timestamptz not null default now(),
  foreign key (family_id, member_id) references public.fg_members(family_id, id) on delete restrict
);
create index if not exists fg_location_member_idx on public.fg_location_shares(family_id, member_id, recorded_at desc);

-- 6. Parental Schedule Profiles, Policies & Time Extension Requests
create table if not exists public.fg_schedule_profiles (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 60),
  profile_type text not null check (profile_type in ('school', 'homework', 'bedtime', 'weekend', 'holiday', 'custom')),
  days_of_week int[] not null default array[1,2,3,4,5],
  start_time text not null check (start_time ~ '^\d{2}:\d{2}$'),
  end_time text not null check (end_time ~ '^\d{2}:\d{2}$'),
  priority int not null default 50 check (priority between 1 and 100),
  enabled boolean not null default true,
  emergency_calls_always_allowed boolean not null default true check (emergency_calls_always_allowed = true),
  created_at timestamptz not null default now()
);

create table if not exists public.fg_policies (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  device_id uuid not null unique,
  daily_limit_minutes int not null default 180 check (daily_limit_minutes between 0 and 1440),
  bedtime_enabled boolean not null default false,
  school_mode_enabled boolean not null default false,
  study_mode_enabled boolean not null default false,
  focus_mode_enabled boolean not null default false,
  install_approval_required boolean not null default true,
  safe_browsing_enabled boolean not null default true,
  purchase_approval_required boolean not null default true,
  camera_allowed boolean not null default true,
  emergency_calls_allowed boolean not null default true check (emergency_calls_allowed = true),
  paused_until timestamptz,
  revision int not null default 1,
  sync_state text not null default 'pending' check (sync_state in (
    'requested', 'pending', 'acknowledged', 'applied', 'failed', 'expired', 'cancelled', 'unsupported'
  )),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  foreign key (family_id, device_id) references public.fg_devices(family_id, id) on delete restrict
);

create table if not exists public.fg_web_safety_rules (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  device_id uuid,
  rule_type text not null check (rule_type in ('category_block', 'allow_domain', 'block_domain', 'school_schedule')),
  target text not null check (length(trim(target)) between 2 and 120),
  enabled boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.fg_time_requests (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  member_id uuid not null,
  device_id uuid not null,
  requested_minutes int not null check (requested_minutes between 5 and 240),
  app_label text,
  reason text check (reason is null or length(reason) <= 240),
  status text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'expired')),
  resolved_by uuid,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (family_id, member_id) references public.fg_members(family_id, id) on delete restrict,
  foreign key (family_id, device_id) references public.fg_devices(family_id, id) on delete restrict
);

-- 7. Emergency SOS Events & Trusted Family Contacts
create table if not exists public.fg_trusted_contacts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  relationship text not null default 'Guardian',
  phone_tail text not null check (length(trim(phone_tail)) between 2 and 10),
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.fg_sos_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  member_id uuid not null,
  device_id uuid,
  status text not null default 'active' check (status in ('active', 'acknowledged', 'resolved')),
  note text check (note is null or length(note) <= 300),
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  triggered_at timestamptz not null default now(),
  resolved_by uuid,
  resolved_at timestamptz,
  foreign key (family_id, member_id) references public.fg_members(family_id, id) on delete restrict
);

-- 8. Reliable Device Command Queue (8 honest states, never simulated as applied)
create table if not exists public.fg_device_commands (
  id uuid primary key default gen_random_uuid(),
  seq bigserial unique not null,
  family_id uuid not null references public.fg_families(id) on delete restrict,
  device_id uuid not null,
  command_type text not null check (command_type in (
    'refresh_status',
    'find_device',
    'ring',
    'stop_ring',
    'sync_policy',
    'restore_normal_access',
    'start_support_session',
    'end_support_session',
    'release_device'
  )),
  state text not null default 'requested' check (state in (
    'requested', 'pending', 'acknowledged', 'applied', 'failed', 'expired', 'cancelled', 'unsupported'
  )),
  reason text check (reason is null or length(reason) <= 300),
  idempotency_key text not null unique,
  requested_by uuid default auth.uid(),
  requested_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  completed_at timestamptz,
  failure_reason text,
  foreign key (family_id, device_id) references public.fg_devices(family_id, id) on delete restrict
);
create index if not exists fg_commands_device_idx on public.fg_device_commands(family_id, device_id, seq desc);

-- 9. Immutable Family Audit Log
create table if not exists public.fg_audit_logs (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.fg_families(id) on delete restrict,
  actor uuid,
  actor_role text not null,
  event_type text not null,
  target_type text,
  target_id uuid,
  summary text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists fg_audit_family_idx on public.fg_audit_logs(family_id, created_at desc);

-- Helper membership checks (security definer with locked search_path)
create or replace function fg_private.is_family_member(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.fg_members m
    where m.family_id = p_family and m.actor = auth.uid() and m.archived_at is null
  );
$$;

create or replace function fg_private.is_family_guardian(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.fg_members m
    where m.family_id = p_family
      and m.actor = auth.uid()
      and m.role in ('primary_guardian', 'guardian')
      and m.archived_at is null
  );
$$;

create or replace function fg_private.write_audit(
  p_family uuid,
  p_actor_role text,
  p_event_type text,
  p_target_type text,
  p_target_id uuid,
  p_summary text,
  p_details jsonb default '{}'::jsonb
)
returns void language sql security definer set search_path = '' as $$
  insert into public.fg_audit_logs(family_id, actor, actor_role, event_type, target_type, target_id, summary, details)
  values (p_family, auth.uid(), p_actor_role, p_event_type, p_target_type, p_target_id, p_summary, coalesce(p_details, '{}'::jsonb));
$$;

-- Enable RLS & Lock down direct writes on every fg_* table (strict family isolation!)
do $$
declare t text;
begin
  foreach t in array array[
    'fg_families', 'fg_members', 'fg_devices', 'fg_safe_zones',
    'fg_location_shares', 'fg_schedule_profiles', 'fg_policies',
    'fg_web_safety_rules', 'fg_time_requests', 'fg_trusted_contacts',
    'fg_sos_events', 'fg_device_commands', 'fg_audit_logs'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

create policy fg_families_read on public.fg_families for select to authenticated
  using (fg_private.is_family_member(id));
create policy fg_members_read on public.fg_members for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_devices_read on public.fg_devices for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_safe_zones_read on public.fg_safe_zones for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_location_read on public.fg_location_shares for select to authenticated
  using (
    fg_private.is_family_guardian(family_id)
    or member_id in (select id from public.fg_members where family_id = fg_location_shares.family_id and actor = auth.uid())
  );
create policy fg_schedules_read on public.fg_schedule_profiles for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_policies_read on public.fg_policies for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_web_rules_read on public.fg_web_safety_rules for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_time_req_read on public.fg_time_requests for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_trusted_read on public.fg_trusted_contacts for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_sos_read on public.fg_sos_events for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_commands_read on public.fg_device_commands for select to authenticated
  using (fg_private.is_family_member(family_id));
create policy fg_audit_read on public.fg_audit_logs for select to authenticated
  using (fg_private.is_family_guardian(family_id));

-- RPC: Create Family + primary guardian profile
create or replace function public.fg_create_family(p_name text, p_guardian_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_family_id uuid;
  v_member_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Family name must be at least 2 characters' using errcode = '22023'; end if;

  insert into public.fg_families(name, created_by) values (trim(p_name), auth.uid()) returning id into v_family_id;
  insert into public.fg_members(family_id, actor, display_name, role, age_group)
    values (v_family_id, auth.uid(), coalesce(nullif(trim(p_guardian_name), ''), 'Guardian'), 'primary_guardian', 'adult')
    returning id into v_member_id;

  perform fg_private.write_audit(v_family_id, 'primary_guardian', 'family.created', 'family', v_family_id, 'Created family workspace');
  return jsonb_build_object('family_id', v_family_id, 'member_id', v_member_id);
end $$;

-- RPC: Update parental policy (BLOCKS applying child controls to adult devices!)
create or replace function public.fg_update_policy(
  p_family uuid,
  p_device uuid,
  p_daily_limit_minutes int,
  p_bedtime_enabled boolean,
  p_school_mode_enabled boolean,
  p_safe_browsing_enabled boolean,
  p_install_approval_required boolean
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_dev public.fg_devices%rowtype;
  v_member public.fg_members%rowtype;
  v_rev int;
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  select * into v_dev from public.fg_devices where family_id = p_family and id = p_device for update;
  if not found then raise exception 'Device not found' using errcode = '22023'; end if;
  select * into v_member from public.fg_members where family_id = p_family and id = v_dev.member_id;
  if v_member.role <> 'child' then
    raise exception 'Parental control policies can only be applied to supervised child accounts' using errcode = '22023';
  end if;

  insert into public.fg_policies(
    family_id, device_id, daily_limit_minutes, bedtime_enabled, school_mode_enabled,
    safe_browsing_enabled, install_approval_required, revision, sync_state, updated_by, updated_at
  ) values (
    p_family, p_device, greatest(0, least(1440, p_daily_limit_minutes)), p_bedtime_enabled, p_school_mode_enabled,
    p_safe_browsing_enabled, p_install_approval_required, 1, 'pending', auth.uid(), now()
  )
  on conflict (device_id) do update set
    daily_limit_minutes = excluded.daily_limit_minutes,
    bedtime_enabled = excluded.bedtime_enabled,
    school_mode_enabled = excluded.school_mode_enabled,
    safe_browsing_enabled = excluded.safe_browsing_enabled,
    install_approval_required = excluded.install_approval_required,
    revision = public.fg_policies.revision + 1,
    sync_state = 'pending',
    updated_by = auth.uid(),
    updated_at = now()
  returning revision into v_rev;

  perform fg_private.write_audit(
    p_family, 'guardian', 'policy.updated', 'device', p_device,
    'Updated parental policy (revision ' || v_rev || ')',
    jsonb_build_object('daily_limit_minutes', p_daily_limit_minutes, 'revision', v_rev)
  );
  return jsonb_build_object('ok', true, 'revision', v_rev, 'sync_state', 'pending');
end $$;

-- RPC: Issue honest device command (prioritizes restore/release; prevents duplicates)
create or replace function public.fg_issue_command(
  p_family uuid,
  p_device uuid,
  p_command_type text,
  p_reason text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_state text := 'requested';
  v_key text := p_family::text || ':' || p_device::text || ':' || p_command_type || ':' || floor(extract(epoch from now()) / 30)::text;
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  if not exists (select 1 from public.fg_devices where family_id = p_family and id = p_device) then
    raise exception 'Device not found' using errcode = '22023';
  end if;

  if p_command_type = 'restore_normal_access' or p_command_type = 'release_device' then
    update public.fg_device_commands
    set state = 'cancelled', completed_at = now()
    where family_id = p_family and device_id = p_device
      and state in ('requested', 'pending')
      and command_type not in ('restore_normal_access', 'release_device');
  end if;

  insert into public.fg_device_commands(family_id, device_id, command_type, state, reason, idempotency_key, requested_by)
  values (p_family, p_device, p_command_type, v_state, nullif(trim(coalesce(p_reason, '')), ''), v_key, auth.uid())
  on conflict (idempotency_key) do update set reason = coalesce(excluded.reason, public.fg_device_commands.reason)
  returning id, state into v_id, v_state;

  if p_command_type = 'release_device' then
    update public.fg_devices set enrollment_status = 'release_pending' where family_id = p_family and id = p_device;
  end if;

  perform fg_private.write_audit(p_family, 'guardian', 'command.' || p_command_type, 'device', p_device, 'Issued ' || p_command_type);
  return jsonb_build_object('command_id', v_id, 'state', v_state);
end $$;

-- RPC: Adult voluntary location toggle (adults always control their own sharing)
create or replace function public.fg_set_my_location_sharing(p_family uuid, p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_member_id uuid;
begin
  select id into v_member_id
  from public.fg_members
  where family_id = p_family and actor = auth.uid() and archived_at is null
  limit 1;
  if v_member_id is null then raise exception 'Member not found' using errcode = '42501'; end if;

  update public.fg_members
  set location_sharing_enabled = p_enabled,
      location_consent_at = case when p_enabled then now() else location_consent_at end,
      location_revoked_at = case when not p_enabled then now() else null end
  where family_id = p_family and id = v_member_id;

  perform fg_private.write_audit(
    p_family, 'member', case when p_enabled then 'location.enabled' else 'location.revoked' end,
    'member', v_member_id, case when p_enabled then 'Enabled location sharing' else 'Paused/revoked location sharing' end
  );
  return jsonb_build_object('ok', true, 'location_sharing_enabled', p_enabled);
end $$;

-- RPC: Non-destructive archive member (never deletes historical safety/SOS records)
create or replace function public.fg_archive_member(p_family uuid, p_member uuid, p_archive boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not fg_private.is_family_guardian(p_family) then raise exception 'Guardian access required' using errcode = '42501'; end if;
  update public.fg_members
  set archived_at = case when p_archive then now() else null end
  where family_id = p_family and id = p_member and role <> 'primary_guardian';

  perform fg_private.write_audit(
    p_family, 'guardian', case when p_archive then 'member.archived' else 'member.restored' end,
    'member', p_member, case when p_archive then 'Archived family member' else 'Restored family member' end
  );
  return jsonb_build_object('ok', true, 'archived', p_archive);
end $$;

-- Lock down execute privileges
revoke execute on function
  public.fg_create_family(text, text),
  public.fg_update_policy(uuid, uuid, int, boolean, boolean, boolean, boolean),
  public.fg_issue_command(uuid, uuid, text, text),
  public.fg_set_my_location_sharing(uuid, boolean),
  public.fg_archive_member(uuid, uuid, boolean)
from public, anon, authenticated;

grant execute on function
  public.fg_create_family(text, text),
  public.fg_update_policy(uuid, uuid, int, boolean, boolean, boolean, boolean),
  public.fg_issue_command(uuid, uuid, text, text),
  public.fg_set_my_location_sharing(uuid, boolean),
  public.fg_archive_member(uuid, uuid, boolean)
to authenticated;
