-- Safety Guard: Device Health History, Security Compliance, Recovery Incidents & Policy Versions (additive only)
-- Privacy boundary: NO contacts, SMS, call logs, photos, browsing history, or continuous location tracking.

-- 1. Device health & security compliance history (DEV-01..20, SEC-01..12)
create table if not exists public.corporate_device_health_history (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  manufacturer text not null default '',
  model text not null default '',
  android_version text not null default '',
  security_patch text not null default '',
  serial_tail text not null default '',
  battery_pct integer check (battery_pct is null or battery_pct between 0 and 100),
  charging boolean,
  storage_total_mb bigint check (storage_total_mb is null or storage_total_mb >= 0),
  storage_available_mb bigint check (storage_available_mb is null or storage_available_mb >= 0),
  screen_lock_compliant boolean,
  encryption_compliant boolean,
  integrity_compromised boolean,
  app_version text not null default '',
  applied_policy_version integer,
  confirmed_policy_status text not null default 'unconfirmed',
  update_available boolean,
  capabilities jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade,
  foreign key (shop, device) references public.devices(shop, id) on delete cascade
);
create index if not exists corporate_health_shop_loan_time_idx
  on public.corporate_device_health_history (shop, loan, recorded_at desc);
create index if not exists corporate_health_shop_device_idx
  on public.corporate_device_health_history (shop, device);

alter table public.corporate_device_health_history enable row level security;
revoke all on public.corporate_device_health_history from public, anon, authenticated;
grant select on public.corporate_device_health_history to authenticated;
drop policy if exists read_corporate_health_history on public.corporate_device_health_history;
create policy read_corporate_health_history on public.corporate_device_health_history for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_device_health_history.shop
      and m.actor = auth.uid()
      and m.role in ('owner', 'cashier')
  ));

-- 2. Authorized lost/stolen device recovery incidents (REC-01..12)
create table if not exists public.corporate_recovery_incidents (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  incident_type text not null check (incident_type in ('lost', 'stolen')),
  status text not null default 'open' check (status in ('open', 'recovered', 'cancelled')),
  reason text not null check (length(trim(reason)) between 5 and 500),
  recovery_message text not null default 'If found, please return to the company IT department.',
  support_contact text not null default '',
  reported_by uuid default auth.uid(),
  reported_at timestamptz not null default now(),
  resolved_by uuid,
  resolved_at timestamptz,
  resolution_note text not null default '',
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade,
  foreign key (shop, device) references public.devices(shop, id) on delete cascade
);
create index if not exists corporate_recovery_shop_loan_idx
  on public.corporate_recovery_incidents (shop, loan, reported_at desc);
create index if not exists corporate_recovery_shop_device_idx
  on public.corporate_recovery_incidents (shop, device);

alter table public.corporate_recovery_incidents enable row level security;
revoke all on public.corporate_recovery_incidents from public, anon, authenticated;
grant select on public.corporate_recovery_incidents to authenticated;
drop policy if exists read_corporate_recovery_incidents on public.corporate_recovery_incidents;
create policy read_corporate_recovery_incidents on public.corporate_recovery_incidents for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_recovery_incidents.shop
      and m.actor = auth.uid()
      and m.role in ('owner', 'cashier')
  ));

-- 3. Policy version history & templates (POL-01..19)
create table if not exists public.corporate_policy_versions (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id) on delete cascade,
  loan uuid,
  version integer not null check (version >= 1),
  scope text not null check (scope in ('default', 'branch', 'department', 'device')),
  scope_key text not null default '',
  policy jsonb not null default '{}'::jsonb,
  archived boolean not null default false,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade
);
create index if not exists corporate_policy_versions_shop_idx
  on public.corporate_policy_versions (shop, scope, version desc);
create index if not exists corporate_policy_versions_shop_loan_idx
  on public.corporate_policy_versions (shop, loan);

alter table public.corporate_policy_versions enable row level security;
revoke all on public.corporate_policy_versions from public, anon, authenticated;
grant select on public.corporate_policy_versions to authenticated;
drop policy if exists read_corporate_policy_versions on public.corporate_policy_versions;
create policy read_corporate_policy_versions on public.corporate_policy_versions for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_policy_versions.shop
      and m.actor = auth.uid()
      and m.role in ('owner', 'cashier')
  ));

-- 4. RPC: Device-authenticated health & compliance report
create or replace function public.device_report_health_by_token(
  p_agreement uuid,
  p_enrollment_token text,
  p_health jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  new_id uuid;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  insert into public.corporate_device_health_history(
    shop, loan, device,
    manufacturer, model, android_version, security_patch, serial_tail,
    battery_pct, charging, storage_total_mb, storage_available_mb,
    screen_lock_compliant, encryption_compliant, integrity_compromised,
    app_version, applied_policy_version, confirmed_policy_status, update_available, capabilities
  ) values (
    caller.shop, p_agreement, caller.device,
    coalesce(p_health->>'manufacturer', ''),
    coalesce(p_health->>'model', ''),
    coalesce(p_health->>'android_version', ''),
    coalesce(p_health->>'security_patch', ''),
    coalesce(p_health->>'serial_tail', ''),
    nullif(p_health->>'battery_pct', '')::int,
    (p_health->>'charging')::boolean,
    nullif(p_health->>'storage_total_mb', '')::bigint,
    nullif(p_health->>'storage_available_mb', '')::bigint,
    (p_health->>'screen_lock_compliant')::boolean,
    (p_health->>'encryption_compliant')::boolean,
    (p_health->>'integrity_compromised')::boolean,
    coalesce(p_health->>'app_version', ''),
    nullif(p_health->>'applied_policy_version', '')::int,
    coalesce(nullif(p_health->>'confirmed_policy_status', ''), 'unconfirmed'),
    (p_health->>'update_available')::boolean,
    coalesce(p_health->'capabilities', '{}'::jsonb)
  ) returning id into new_id;

  return jsonb_build_object('ok', true, 'id', new_id);
end $$;

-- 5. RPCs: Lost/stolen incident reporting & resolution (aal2 owner only)
create or replace function public.corporate_report_recovery_incident(
  p_shop uuid,
  p_loan uuid,
  p_incident_type text,
  p_reason text,
  p_recovery_message text default 'If found, please return to the company IT department.',
  p_support_contact text default ''
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  agr_device uuid;
  inc_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if p_incident_type not in ('lost', 'stolen') then
    raise exception 'Incident type must be lost or stolen' using errcode = '22023';
  end if;

  select a.device into agr_device from public.agreements a where a.shop = p_shop and a.id = p_loan;
  if not found then raise exception 'Asset unavailable' using errcode = '42501'; end if;

  insert into public.corporate_recovery_incidents(shop, loan, device, incident_type, reason, recovery_message, support_contact, reported_by)
  values (p_shop, p_loan, agr_device, p_incident_type, trim(p_reason), trim(coalesce(p_recovery_message, '')), trim(coalesce(p_support_contact, '')), auth.uid())
  returning id into inc_id;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'corporate.recovery_reported',
    null, emilock_private.derive_compliance_state(p_shop, p_loan),
    jsonb_build_object('incident_id', inc_id, 'type', p_incident_type, 'reason', trim(p_reason))
  );
  return inc_id;
end $$;

create or replace function public.corporate_resolve_recovery_incident(
  p_shop uuid,
  p_incident_id uuid,
  p_resolution_note text default 'Device recovered'
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  inc record;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.corporate_recovery_incidents
  set status = 'recovered', resolved_by = auth.uid(), resolved_at = now(), resolution_note = trim(coalesce(p_resolution_note, ''))
  where shop = p_shop and id = p_incident_id and status = 'open'
  returning loan into inc;

  if not found then raise exception 'Open incident not found' using errcode = '22023'; end if;

  perform emilock_private.write_compliance_audit(
    p_shop, inc.loan, 'owner', 'corporate.recovery_resolved',
    null, emilock_private.derive_compliance_state(p_shop, inc.loan),
    jsonb_build_object('incident_id', p_incident_id, 'note', trim(coalesce(p_resolution_note, '')))
  );
end $$;

revoke all on function public.device_report_health_by_token(uuid, text, jsonb) from public;
grant execute on function public.device_report_health_by_token(uuid, text, jsonb) to anon, authenticated;
revoke all on function public.corporate_report_recovery_incident(uuid, uuid, text, text, text, text) from public, anon;
grant execute on function public.corporate_report_recovery_incident(uuid, uuid, text, text, text, text) to authenticated;
revoke all on function public.corporate_resolve_recovery_incident(uuid, uuid, text) from public, anon;
grant execute on function public.corporate_resolve_recovery_incident(uuid, uuid, text) to authenticated;
