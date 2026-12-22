-- Migration #18: Universal Device Compatibility Registry (14+ OEMs)
-- Enforces strict evidence rule: an untested or unauthorized device can NEVER be marked 'fully_compatible'.

create table if not exists public.device_compatibility_registry (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id),
  manufacturer text not null check (length(trim(manufacturer)) between 1 and 60),
  model text not null check (length(trim(model)) between 1 and 120),
  android_version text not null check (length(trim(android_version)) between 1 and 40),
  firmware_version text not null default '' check (length(firmware_version) <= 120),
  app_version text not null default '' check (length(app_version) <= 40),
  capabilities jsonb not null default '{}'::jsonb,
  authorization_status text not null default 'unverified_not_authorized' check (
    authorization_status in (
      'simulated_only',
      'unverified_not_authorized',
      'authorized_test_only',
      'authorized_pilot'
    )
  ),
  enrollment_validation text not null default 'untested' check (
    enrollment_validation in ('untested', 'pass', 'fail', 'blocked')
  ),
  emergency_access_validation text not null default 'untested' check (
    emergency_access_validation in ('untested', 'pass', 'fail', 'blocked')
  ),
  offline_recovery_validation text not null default 'untested' check (
    offline_recovery_validation in ('untested', 'pass', 'fail', 'blocked')
  ),
  safe_restoration_validation text not null default 'untested' check (
    safe_restoration_validation in ('untested', 'pass', 'fail', 'blocked')
  ),
  permanent_release_validation text not null default 'untested' check (
    permanent_release_validation in ('untested', 'pass', 'fail', 'blocked')
  ),
  overall_status text not null default 'untested' check (
    overall_status in ('untested', 'partial', 'simulated_only', 'unsupported', 'fully_compatible')
  ),
  known_limitations text not null default '' check (length(known_limitations) <= 1000),
  test_evidence text not null default '' check (length(test_evidence) <= 2000),
  last_tested_at date,
  updated_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop, manufacturer, model, android_version)
);

create index if not exists compat_registry_shop_mfg_idx
  on public.device_compatibility_registry(shop, manufacturer, overall_status);

alter table public.device_compatibility_registry enable row level security;
revoke all on public.device_compatibility_registry from public, anon, authenticated;
grant select on public.device_compatibility_registry to authenticated;

drop policy if exists read_compat_registry on public.device_compatibility_registry;
create policy read_compat_registry on public.device_compatibility_registry
  for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

-- Hard guard: derive/validate overall_status so untested or unauthorized devices cannot claim 'fully_compatible'
create or replace function emilock_private.compute_compatibility_status()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.enrollment_validation = 'fail'
     or new.emergency_access_validation = 'fail'
     or new.offline_recovery_validation = 'fail'
     or new.safe_restoration_validation = 'fail'
     or new.permanent_release_validation = 'fail' then
    new.overall_status := 'unsupported';
  elsif new.authorization_status = 'authorized_pilot'
        and new.last_tested_at is not null
        and length(trim(new.test_evidence)) > 0
        and new.enrollment_validation = 'pass'
        and new.emergency_access_validation = 'pass'
        and new.offline_recovery_validation = 'pass'
        and new.safe_restoration_validation = 'pass'
        and new.permanent_release_validation = 'pass' then
    new.overall_status := 'fully_compatible';
  elsif new.authorization_status = 'simulated_only'
        and new.enrollment_validation = 'untested'
        and new.emergency_access_validation = 'untested'
        and new.offline_recovery_validation = 'untested'
        and new.safe_restoration_validation = 'untested'
        and new.permanent_release_validation = 'untested' then
    new.overall_status := 'simulated_only';
  elsif new.enrollment_validation = 'pass'
        or new.emergency_access_validation = 'pass'
        or new.offline_recovery_validation = 'pass'
        or new.safe_restoration_validation = 'pass'
        or new.permanent_release_validation = 'pass' then
    new.overall_status := 'partial';
  else
    new.overall_status := 'untested';
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists zz_compute_compatibility_status on public.device_compatibility_registry;
create trigger zz_compute_compatibility_status
  before insert or update on public.device_compatibility_registry
  for each row execute function emilock_private.compute_compatibility_status();

create or replace function emilock_private.upsert_device_compatibility(
  p_shop uuid,
  p_manufacturer text,
  p_model text,
  p_android_version text,
  p_firmware_version text default '',
  p_app_version text default '',
  p_capabilities jsonb default '{}'::jsonb,
  p_authorization_status text default 'unverified_not_authorized',
  p_enrollment_validation text default 'untested',
  p_emergency_access_validation text default 'untested',
  p_offline_recovery_validation text default 'untested',
  p_safe_restoration_validation text default 'untested',
  p_permanent_release_validation text default 'untested',
  p_known_limitations text default '',
  p_test_evidence text default '',
  p_last_tested_at date default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  rec public.device_compatibility_registry%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if jsonb_typeof(coalesce(p_capabilities, '{}'::jsonb)) is distinct from 'object' then
    raise exception 'Capabilities must be a JSON object' using errcode = '22023';
  end if;

  insert into public.device_compatibility_registry(
    shop, manufacturer, model, android_version, firmware_version, app_version,
    capabilities, authorization_status,
    enrollment_validation, emergency_access_validation, offline_recovery_validation,
    safe_restoration_validation, permanent_release_validation,
    known_limitations, test_evidence, last_tested_at, updated_by
  )
  values (
    p_shop, trim(p_manufacturer), trim(p_model), trim(p_android_version),
    trim(coalesce(p_firmware_version, '')), trim(coalesce(p_app_version, '')),
    coalesce(p_capabilities, '{}'::jsonb), p_authorization_status,
    p_enrollment_validation, p_emergency_access_validation, p_offline_recovery_validation,
    p_safe_restoration_validation, p_permanent_release_validation,
    trim(coalesce(p_known_limitations, '')), trim(coalesce(p_test_evidence, '')),
    p_last_tested_at, auth.uid()
  )
  on conflict (shop, manufacturer, model, android_version) do update set
    firmware_version = excluded.firmware_version,
    app_version = excluded.app_version,
    capabilities = excluded.capabilities,
    authorization_status = excluded.authorization_status,
    enrollment_validation = excluded.enrollment_validation,
    emergency_access_validation = excluded.emergency_access_validation,
    offline_recovery_validation = excluded.offline_recovery_validation,
    safe_restoration_validation = excluded.safe_restoration_validation,
    permanent_release_validation = excluded.permanent_release_validation,
    known_limitations = excluded.known_limitations,
    test_evidence = excluded.test_evidence,
    last_tested_at = excluded.last_tested_at,
    updated_by = auth.uid()
  returning * into rec;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'compatibility.upserted', null, rec.overall_status,
    jsonb_build_object('manufacturer', rec.manufacturer, 'model', rec.model, 'android', rec.android_version)
  );
  return to_jsonb(rec);
end $$;

create or replace function public.upsert_device_compatibility(
  p_shop uuid,
  p_manufacturer text,
  p_model text,
  p_android_version text,
  p_firmware_version text default '',
  p_app_version text default '',
  p_capabilities jsonb default '{}'::jsonb,
  p_authorization_status text default 'unverified_not_authorized',
  p_enrollment_validation text default 'untested',
  p_emergency_access_validation text default 'untested',
  p_offline_recovery_validation text default 'untested',
  p_safe_restoration_validation text default 'untested',
  p_permanent_release_validation text default 'untested',
  p_known_limitations text default '',
  p_test_evidence text default '',
  p_last_tested_at date default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.upsert_device_compatibility(
    p_shop, p_manufacturer, p_model, p_android_version, p_firmware_version, p_app_version,
    p_capabilities, p_authorization_status, p_enrollment_validation, p_emergency_access_validation,
    p_offline_recovery_validation, p_safe_restoration_validation, p_permanent_release_validation,
    p_known_limitations, p_test_evidence, p_last_tested_at
  );
$$;

create or replace function emilock_private.list_device_compatibility(
  p_shop uuid,
  p_manufacturer text default '',
  p_status text default '',
  p_search text default '',
  p_limit int default 12,
  p_offset int default 0
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_mfg text := nullif(trim(coalesce(p_manufacturer, '')), '');
  v_status text := nullif(trim(coalesce(p_status, '')), '');
  v_q text := nullif(lower(trim(coalesce(p_search, ''))), '');
  v_limit int := greatest(1, least(100, coalesce(p_limit, 12)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_items jsonb;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select count(*)::int into v_total
  from public.device_compatibility_registry r
  where r.shop = p_shop
    and (v_mfg is null or r.manufacturer = v_mfg)
    and (v_status is null or r.overall_status = v_status)
    and (v_q is null or lower(r.manufacturer || ' ' || r.model || ' ' || r.android_version || ' ' || r.known_limitations) like '%' || v_q || '%');

  select coalesce(jsonb_agg(to_jsonb(sub)), '[]') into v_items
  from (
    select *
    from public.device_compatibility_registry r
    where r.shop = p_shop
      and (v_mfg is null or r.manufacturer = v_mfg)
      and (v_status is null or r.overall_status = v_status)
      and (v_q is null or lower(r.manufacturer || ' ' || r.model || ' ' || r.android_version || ' ' || r.known_limitations) like '%' || v_q || '%')
    order by r.manufacturer asc, r.model asc, r.android_version desc
    limit v_limit offset v_offset
  ) sub;

  return jsonb_build_object('total', v_total, 'items', v_items);
end $$;

create or replace function public.list_device_compatibility(
  p_shop uuid,
  p_manufacturer text default '',
  p_status text default '',
  p_search text default '',
  p_limit int default 12,
  p_offset int default 0
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.list_device_compatibility(p_shop, p_manufacturer, p_status, p_search, p_limit, p_offset);
$$;

revoke execute on function
  emilock_private.upsert_device_compatibility(uuid, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, date),
  public.upsert_device_compatibility(uuid, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, date),
  emilock_private.list_device_compatibility(uuid, text, text, text, int, int),
  public.list_device_compatibility(uuid, text, text, text, int, int)
  from public, anon, authenticated;

grant execute on function
  emilock_private.upsert_device_compatibility(uuid, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, date),
  public.upsert_device_compatibility(uuid, text, text, text, text, text, jsonb, text, text, text, text, text, text, text, text, date),
  emilock_private.list_device_compatibility(uuid, text, text, text, int, int),
  public.list_device_compatibility(uuid, text, text, text, int, int)
  to authenticated;
