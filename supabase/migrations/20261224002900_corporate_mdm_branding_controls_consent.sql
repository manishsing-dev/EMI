-- Safety Guard Corporate MDM: Branding, Lock Screen Toggles, Policy Controls, Consent & Private Media Bucket (additive only)

-- 1. Extra employee fields (photo + home address; hidden on lock screen by default)
alter table public.corporate_employees
  add column if not exists photo_path text,
  add column if not exists home_address text not null default '' check (length(home_address) <= 300);

-- 2. Company branding & lock screen visibility settings
create table if not exists public.corporate_company_settings (
  shop uuid primary key references public.shops(id) on delete cascade,
  company_name text not null default '',
  logo_path text,
  address text not null default '',
  support_phone text not null default '',
  return_message text not null default 'If found, please return to the company IT department.',
  lock_screen_fields jsonb not null default jsonb_build_object(
    'show_company_name', true,
    'show_logo', true,
    'show_employee_name', true,
    'show_employee_code', true,
    'show_department', true,
    'show_device_model', true,
    'show_serial_tail', true,
    'show_asset_id', true,
    'show_support_phone', true,
    'show_return_message', true,
    'show_home_address', false,
    'show_personal_mobile', false
  ),
  updated_at timestamptz not null default now()
);
alter table public.corporate_company_settings enable row level security;
revoke all on public.corporate_company_settings from public, anon, authenticated;
grant select on public.corporate_company_settings to authenticated;
drop policy if exists read_corporate_settings on public.corporate_company_settings;
create policy read_corporate_settings on public.corporate_company_settings for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_company_settings.shop and m.actor = auth.uid() and m.role in ('owner', 'cashier')
  ));

-- 3. Company default & per-device Device Owner policy controls
create table if not exists public.corporate_device_policies (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id) on delete cascade,
  loan uuid,
  camera_disabled boolean not null default false,
  screenshots_disabled boolean not null default false,
  usb_file_transfer_disabled boolean not null default false,
  external_storage_disabled boolean not null default false,
  bluetooth_sharing_disabled boolean not null default false,
  printing_disabled boolean not null default false,
  unknown_sources_disabled boolean not null default true,
  hotspot_disabled boolean not null default false,
  wifi_config_disabled boolean not null default false,
  factory_reset_disabled boolean not null default true,
  safe_boot_disabled boolean not null default true,
  debugging_features_disabled boolean not null default true,
  add_user_disabled boolean not null default true,
  modify_accounts_disabled boolean not null default false,
  app_allowlist jsonb not null default '[]'::jsonb,
  app_blocklist jsonb not null default '[]'::jsonb,
  website_blocklist jsonb not null default '[]'::jsonb,
  password_min_length integer not null default 6 check (password_min_length between 4 and 16),
  updated_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade
);
create unique index if not exists corporate_device_policies_default_idx
  on public.corporate_device_policies (shop) where loan is null;
create unique index if not exists corporate_device_policies_loan_idx
  on public.corporate_device_policies (shop, loan) where loan is not null;

alter table public.corporate_device_policies enable row level security;
revoke all on public.corporate_device_policies from public, anon, authenticated;
grant select on public.corporate_device_policies to authenticated;
drop policy if exists read_corporate_policies on public.corporate_device_policies;
create policy read_corporate_policies on public.corporate_device_policies for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_device_policies.shop and m.actor = auth.uid() and m.role in ('owner', 'cashier')
  ));

-- 4. Versioned company phone consent
create table if not exists public.corporate_consent_versions (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id) on delete cascade,
  version integer not null check (version >= 1),
  title text not null,
  body text not null,
  published_at timestamptz not null default now(),
  published_by uuid default auth.uid(),
  unique (shop, version)
);
alter table public.corporate_consent_versions enable row level security;
revoke all on public.corporate_consent_versions from public, anon, authenticated;
grant select on public.corporate_consent_versions to authenticated;
drop policy if exists read_corporate_consent_versions on public.corporate_consent_versions;
create policy read_corporate_consent_versions on public.corporate_consent_versions for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_consent_versions.shop and m.actor = auth.uid() and m.role in ('owner', 'cashier')
  ));

create table if not exists public.corporate_consent_acceptances (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  employee_id uuid,
  version integer not null,
  accepted_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade,
  foreign key (shop, employee_id) references public.corporate_employees(shop, id) on delete set null
);
create index if not exists corporate_consent_acceptances_loan_idx
  on public.corporate_consent_acceptances (shop, loan, accepted_at desc);
create index if not exists corporate_consent_acceptances_emp_idx
  on public.corporate_consent_acceptances (shop, employee_id);

alter table public.corporate_consent_acceptances enable row level security;
revoke all on public.corporate_consent_acceptances from public, anon, authenticated;
grant select on public.corporate_consent_acceptances to authenticated;
drop policy if exists read_corporate_consent_acceptances on public.corporate_consent_acceptances;
create policy read_corporate_consent_acceptances on public.corporate_consent_acceptances for select to authenticated
  using (exists (
    select 1 from public.members m
    where m.shop = corporate_consent_acceptances.shop and m.actor = auth.uid() and m.role in ('owner', 'cashier')
  ));

-- 5. RPCs for settings, policies, and consent (aal2 owner writes + device-token consent accept)
create or replace function public.corporate_upsert_settings(
  p_shop uuid,
  p_company_name text,
  p_logo_path text default null,
  p_address text default '',
  p_support_phone text default '',
  p_return_message text default 'If found, please return to the company IT department.',
  p_lock_screen_fields jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  row_data public.corporate_company_settings%rowtype;
  default_fields jsonb := jsonb_build_object(
    'show_company_name', true, 'show_logo', true, 'show_employee_name', true,
    'show_employee_code', true, 'show_department', true, 'show_device_model', true,
    'show_serial_tail', true, 'show_asset_id', true, 'show_support_phone', true,
    'show_return_message', true, 'show_home_address', false, 'show_personal_mobile', false
  );
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  insert into public.corporate_company_settings(shop, company_name, logo_path, address, support_phone, return_message, lock_screen_fields, updated_at)
  values (
    p_shop, trim(coalesce(p_company_name, '')), nullif(trim(coalesce(p_logo_path, '')), ''),
    trim(coalesce(p_address, '')), trim(coalesce(p_support_phone, '')),
    trim(coalesce(p_return_message, '')), coalesce(p_lock_screen_fields, default_fields), now()
  )
  on conflict (shop) do update set
    company_name = excluded.company_name,
    logo_path = coalesce(excluded.logo_path, public.corporate_company_settings.logo_path),
    address = excluded.address,
    support_phone = excluded.support_phone,
    return_message = excluded.return_message,
    lock_screen_fields = coalesce(p_lock_screen_fields, public.corporate_company_settings.lock_screen_fields),
    updated_at = now()
  returning * into row_data;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'corporate.settings_updated',
    null, null, jsonb_build_object('company_name', row_data.company_name, 'lock_screen_fields', row_data.lock_screen_fields)
  );
  return to_jsonb(row_data);
end $$;

create or replace function public.corporate_upsert_policy(
  p_shop uuid,
  p_loan uuid,
  p_policy jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  row_data public.corporate_device_policies%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  delete from public.corporate_device_policies
  where shop = p_shop and ((p_loan is null and loan is null) or loan = p_loan);

  insert into public.corporate_device_policies(
    shop, loan,
    camera_disabled, screenshots_disabled, usb_file_transfer_disabled, external_storage_disabled,
    bluetooth_sharing_disabled, printing_disabled, unknown_sources_disabled, hotspot_disabled,
    wifi_config_disabled, factory_reset_disabled, safe_boot_disabled, debugging_features_disabled,
    add_user_disabled, modify_accounts_disabled,
    app_allowlist, app_blocklist, website_blocklist, password_min_length, updated_at
  ) values (
    p_shop, p_loan,
    coalesce((p_policy->>'camera_disabled')::boolean, false),
    coalesce((p_policy->>'screenshots_disabled')::boolean, false),
    coalesce((p_policy->>'usb_file_transfer_disabled')::boolean, false),
    coalesce((p_policy->>'external_storage_disabled')::boolean, false),
    coalesce((p_policy->>'bluetooth_sharing_disabled')::boolean, false),
    coalesce((p_policy->>'printing_disabled')::boolean, false),
    coalesce((p_policy->>'unknown_sources_disabled')::boolean, true),
    coalesce((p_policy->>'hotspot_disabled')::boolean, false),
    coalesce((p_policy->>'wifi_config_disabled')::boolean, false),
    coalesce((p_policy->>'factory_reset_disabled')::boolean, true),
    coalesce((p_policy->>'safe_boot_disabled')::boolean, true),
    coalesce((p_policy->>'debugging_features_disabled')::boolean, true),
    coalesce((p_policy->>'add_user_disabled')::boolean, true),
    coalesce((p_policy->>'modify_accounts_disabled')::boolean, false),
    coalesce(p_policy->'app_allowlist', '[]'::jsonb),
    coalesce(p_policy->'app_blocklist', '[]'::jsonb),
    coalesce(p_policy->'website_blocklist', '[]'::jsonb),
    least(16, greatest(4, coalesce((p_policy->>'password_min_length')::int, 6))),
    now()
  ) returning * into row_data;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'corporate.policy_updated',
    null, null, jsonb_build_object('policy_id', row_data.id, 'scope', case when p_loan is null then 'default' else 'device' end)
  );
  return to_jsonb(row_data);
end $$;

create or replace function public.corporate_publish_consent_version(
  p_shop uuid,
  p_title text,
  p_body text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  next_ver integer;
  row_data public.corporate_consent_versions%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select coalesce(max(version), 0) + 1 into next_ver from public.corporate_consent_versions where shop = p_shop;
  insert into public.corporate_consent_versions(shop, version, title, body, published_by)
  values (p_shop, next_ver, trim(p_title), trim(p_body), auth.uid())
  returning * into row_data;
  return to_jsonb(row_data);
end $$;

create or replace function public.corporate_accept_consent_by_token(
  p_agreement uuid,
  p_version integer,
  p_enrollment_token text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  active_emp uuid;
  acc_id uuid;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);
  if not exists (
    select 1 from public.corporate_consent_versions where shop = caller.shop and version = p_version
  ) then raise exception 'Consent version not found' using errcode = '22023'; end if;

  select da.employee_id into active_emp
  from public.corporate_device_assignments da
  where da.shop = caller.shop and da.loan = p_agreement and da.returned_at is null
  order by da.assigned_at desc limit 1;

  insert into public.corporate_consent_acceptances(shop, loan, employee_id, version)
  values (caller.shop, p_agreement, active_emp, p_version)
  returning id into acc_id;

  return jsonb_build_object('accepted', true, 'id', acc_id, 'version', p_version);
end $$;

revoke all on function public.corporate_upsert_settings(uuid, text, text, text, text, text, jsonb) from public, anon;
grant execute on function public.corporate_upsert_settings(uuid, text, text, text, text, text, jsonb) to authenticated;
revoke all on function public.corporate_upsert_policy(uuid, uuid, jsonb) from public, anon;
grant execute on function public.corporate_upsert_policy(uuid, uuid, jsonb) to authenticated;
revoke all on function public.corporate_publish_consent_version(uuid, text, text) from public, anon;
grant execute on function public.corporate_publish_consent_version(uuid, text, text) to authenticated;
revoke all on function public.corporate_accept_consent_by_token(uuid, integer, text) from public;
grant execute on function public.corporate_accept_consent_by_token(uuid, integer, text) to anon, authenticated;

-- 6. Private Storage bucket for employee photos & company logos (short-lived signed URLs only)
insert into storage.buckets (id, name, public)
values ('corporate-media', 'corporate-media', false)
on conflict (id) do nothing;

drop policy if exists corporate_media_read on storage.objects;
create policy corporate_media_read on storage.objects for select to authenticated
  using (
    bucket_id = 'corporate-media'
    and (auth.jwt()->>'aal') = 'aal2'
    and exists (
      select 1 from public.members m
      where m.shop::text = split_part(name, '/', 1)
        and m.actor = auth.uid()
        and m.role in ('owner', 'cashier')
    )
  );

drop policy if exists corporate_media_write on storage.objects;
create policy corporate_media_write on storage.objects for insert to authenticated
  with check (
    bucket_id = 'corporate-media'
    and (auth.jwt()->>'aal') = 'aal2'
    and exists (
      select 1 from public.members m
      where m.shop::text = split_part(name, '/', 1)
        and m.actor = auth.uid()
        and m.role = 'owner'
    )
  );

drop policy if exists corporate_media_delete on storage.objects;
create policy corporate_media_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'corporate-media'
    and (auth.jwt()->>'aal') = 'aal2'
    and exists (
      select 1 from public.members m
      where m.shop::text = split_part(name, '/', 1)
        and m.actor = auth.uid()
        and m.role = 'owner'
    )
  );
