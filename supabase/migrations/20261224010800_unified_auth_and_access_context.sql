-- Unified Authentication, Canonical Profiles, Platform Roles, Organization Memberships & Authoritative Access Context
-- Additive and backward-compatible across SalesTeam, Safety Guard, and existing RLS policies.

-- 1. Canonical user profile linked 1:1 to auth.users(id)
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text,
  phone text,
  avatar_url text,
  status text not null default 'active' check (status in ('active', 'suspended')),
  suspension_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists user_profiles_status_idx on public.user_profiles (status);

alter table public.user_profiles enable row level security;
revoke all on public.user_profiles from public, anon, authenticated;
grant select, insert, update on public.user_profiles to authenticated;

drop policy if exists "user_profiles_select_self_or_platform" on public.user_profiles;
create policy "user_profiles_select_self_or_platform" on public.user_profiles
  for select to authenticated
  using (
    (select auth.uid()) = id
    or public.is_platform_admin()
  );

drop policy if exists "user_profiles_insert_self" on public.user_profiles;
create policy "user_profiles_insert_self" on public.user_profiles
  for insert to authenticated
  with check (
    (select auth.uid()) = id
    and status = 'active'
    and suspension_reason is null
  );

drop policy if exists "user_profiles_update_self" on public.user_profiles;
create policy "user_profiles_update_self" on public.user_profiles
  for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create or replace function emilock_private.guard_user_profile_protected_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  jwt_role text := coalesce(auth.jwt()->>'role', '');
begin
  if jwt_role = 'service_role' or auth.uid() is null then
    new.updated_at := now();
    return new;
  end if;

  if (new.status is distinct from old.status or new.suspension_reason is distinct from old.suspension_reason)
     and not public.is_platform_owner() then
    raise exception 'Only an authorized platform owner may alter account status' using errcode = '42501';
  end if;

  new.email := old.email;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists zz_guard_user_profile_protected_fields on public.user_profiles;
create trigger zz_guard_user_profile_protected_fields
  before update on public.user_profiles
  for each row execute function emilock_private.guard_user_profile_protected_fields();

-- Backfill canonical user_profiles for existing auth.users rows safely without duplicating credentials or relying on optional columns.
insert into public.user_profiles (id, full_name, email, status)
select
  u.id,
  coalesce(
    nullif(btrim(coalesce(to_jsonb(u)->'raw_user_meta_data'->>'full_name', '')), ''),
    nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
    'User'
  ),
  lower(u.email),
  case
    when (to_jsonb(u)->>'deleted_at') is not null
      or ((to_jsonb(u)->>'banned_until') is not null and (to_jsonb(u)->>'banned_until')::timestamptz > now())
    then 'suspended'
    else 'active'
  end
from auth.users u
on conflict (id) do nothing;

-- 2. Extend emilock_private.platform_admins + append-only audit log
alter table emilock_private.platform_admins
  add column if not exists platform_role text not null default 'platform_admin',
  add column if not exists is_active boolean not null default true,
  add column if not exists granted_by uuid references auth.users(id),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists revoked_at timestamptz,
  add column if not exists revocation_reason text;

create index if not exists platform_admins_granted_by_idx on emilock_private.platform_admins (granted_by);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'emilock_private.platform_admins'::regclass
      and conname = 'platform_admins_role_check'
  ) then
    alter table emilock_private.platform_admins
      add constraint platform_admins_role_check
      check (platform_role in ('platform_owner', 'platform_admin'));
  end if;
end $$;

create table if not exists corporate_private.platform_admin_audit (
  id uuid primary key default gen_random_uuid(),
  target_actor uuid not null references auth.users(id),
  platform_role text not null check (platform_role in ('platform_owner', 'platform_admin')),
  action text not null check (action in ('granted', 'role_updated', 'revoked', 'reactivated', 'user_suspended', 'user_reactivated')),
  actor_id uuid references auth.users(id),
  reason text not null,
  recorded_at timestamptz not null default now()
);

create index if not exists platform_admin_audit_target_idx on corporate_private.platform_admin_audit (target_actor, recorded_at desc);
create index if not exists platform_admin_audit_actor_idx on corporate_private.platform_admin_audit (actor_id);
alter table corporate_private.platform_admin_audit enable row level security;
revoke all on corporate_private.platform_admin_audit from public, anon, authenticated;

-- Update platform checks to require active, unrevoked role + active user profile.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from emilock_private.platform_admins p
    left join public.user_profiles up on up.id = p.actor
    where p.actor = (select auth.uid())
      and p.is_active = true
      and p.revoked_at is null
      and p.platform_role in ('platform_owner', 'platform_admin')
      and coalesce(up.status, 'active') = 'active'
  );
$$;
revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;

create or replace function public.is_platform_owner()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false) and exists (
    select 1
    from emilock_private.platform_admins p
    left join public.user_profiles up on up.id = p.actor
    where p.actor = (select auth.uid())
      and p.is_active = true
      and p.revoked_at is null
      and p.platform_role = 'platform_owner'
      and coalesce(up.status, 'active') = 'active'
  );
$$;
revoke all on function public.is_platform_owner() from public, anon;
grant execute on function public.is_platform_owner() to authenticated;

create or replace function corporate_private.is_platform_reviewer()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false) and exists (
    select 1
    from emilock_private.platform_admins p
    left join public.user_profiles up on up.id = p.actor
    where p.actor = (select auth.uid())
      and p.is_active = true
      and p.revoked_at is null
      and p.platform_role in ('platform_owner', 'platform_admin')
      and coalesce(up.status, 'active') = 'active'
  );
$$;
revoke all on function corporate_private.is_platform_reviewer() from public, anon, authenticated;

-- 3. Extend organization roles non-destructively to cover canonical roles
alter table corporate_private.memberships
  add column if not exists invited_by uuid references auth.users(id),
  add column if not exists joined_at timestamptz,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now();

update corporate_private.memberships
set joined_at = coalesce(joined_at, created_at)
where joined_at is null;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'corporate_private.memberships'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%role%';
  if c_name is not null then
    execute format('alter table corporate_private.memberships drop constraint %I', c_name);
  end if;
  alter table corporate_private.memberships
    add constraint memberships_role_check check (role in (
      'company_owner', 'company_admin', 'it_admin', 'hr_manager',
      'asset_manager', 'sales_employee', 'accountant', 'auditor', 'viewer'
    ));
end $$;

do $$
declare
  c_name text;
begin
  select conname into c_name
  from pg_constraint
  where conrelid = 'corporate_private.company_invitations'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%role%';
  if c_name is not null then
    execute format('alter table corporate_private.company_invitations drop constraint %I', c_name);
  end if;
  alter table corporate_private.company_invitations
    add constraint company_invitations_role_check check (role in (
      'company_admin', 'it_admin', 'hr_manager',
      'asset_manager', 'sales_employee', 'accountant', 'auditor', 'viewer'
    ));
end $$;

insert into corporate_private.role_permissions (role, permission) values
  ('sales_employee', 'organization.read'),
  ('sales_employee', 'sales.read'),
  ('sales_employee', 'sales.create'),
  ('sales_employee', 'devices.register'),
  ('accountant', 'organization.read'),
  ('accountant', 'payments.read'),
  ('accountant', 'payments.record'),
  ('accountant', 'reports.read')
on conflict (role, permission) do nothing;

-- Preserve explicit canonical mapping without granting unintended extra permissions.
create or replace function corporate_private.resolve_canonical_org_role(p_corp_role text, p_member_role text)
returns text
language sql
immutable
as $$
  select case
    when p_corp_role is not null then
      case p_corp_role
        when 'company_owner' then 'company_owner'
        when 'company_admin' then 'company_admin'
        when 'asset_manager' then 'asset_manager'
        when 'sales_employee' then 'sales_employee'
        when 'accountant' then 'accountant'
        when 'it_admin' then 'company_admin'
        when 'hr_manager' then 'company_admin'
        when 'auditor' then 'viewer'
        else 'viewer'
      end
    when p_member_role = 'owner' then 'company_owner'
    when p_member_role = 'cashier' then 'accountant'
    when p_member_role = 'clerk' then 'asset_manager'
    else 'viewer'
  end;
$$;
revoke all on function corporate_private.resolve_canonical_org_role(text, text) from public, anon, authenticated;

-- Safe profile self-update RPC (never alters role or status).
create or replace function public.update_my_user_profile(
  p_full_name text,
  p_phone text default null,
  p_avatar_url text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_row public.user_profiles%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select lower(email) into v_email from auth.users where id = v_uid;

  insert into public.user_profiles (id, full_name, email, phone, avatar_url)
  values (
    v_uid,
    coalesce(nullif(btrim(p_full_name), ''), 'User'),
    v_email,
    nullif(btrim(coalesce(p_phone, '')), ''),
    nullif(btrim(coalesce(p_avatar_url, '')), '')
  )
  on conflict (id) do update set
    full_name = coalesce(nullif(btrim(excluded.full_name), ''), public.user_profiles.full_name),
    phone = excluded.phone,
    avatar_url = excluded.avatar_url,
    updated_at = now()
  returning * into v_row;

  return to_jsonb(v_row);
end $$;
revoke all on function public.update_my_user_profile(text, text, text) from public, anon;
grant execute on function public.update_my_user_profile(text, text, text) to authenticated;

-- Platform owner user suspension / admin delegation RPC (never modifies platform_owner self).
create or replace function public.platform_set_user_status(
  p_user_id uuid,
  p_status text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
begin
  if not public.is_platform_owner() then
    raise exception 'Platform owner required' using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = v_uid then
    raise exception 'Cannot alter your own account status' using errcode = '42501';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'Provide a reason (5-500 chars)' using errcode = '22023';
  end if;

  select lower(email) into v_email from auth.users where id = p_user_id;
  if not found then
    raise exception 'User not found' using errcode = '22023';
  end if;

  insert into public.user_profiles (id, full_name, email, status, suspension_reason)
  values (p_user_id, coalesce(split_part(v_email, '@', 1), 'User'), v_email, p_status, case when p_status = 'suspended' then btrim(p_reason) else null end)
  on conflict (id) do update set
    status = excluded.status,
    suspension_reason = excluded.suspension_reason,
    updated_at = now();

  insert into corporate_private.platform_admin_audit (target_actor, platform_role, action, actor_id, reason)
  values (
    p_user_id,
    'platform_admin',
    case when p_status = 'suspended' then 'user_suspended' else 'user_reactivated' end,
    v_uid,
    btrim(p_reason)
  );
end $$;
revoke all on function public.platform_set_user_status(uuid, text, text) from public, anon;
grant execute on function public.platform_set_user_status(uuid, text, text) to authenticated;

-- 4. Authoritative Backend Access Context RPC (zero caller-spoofable params)
create or replace function public.get_my_access_context(p_organization_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_email_confirmed boolean := false;
  v_banned boolean := false;
  v_deleted boolean := false;
  v_meta_name text := '';
  v_profile public.user_profiles%rowtype;
  v_account_status text := 'active';
  v_aal text := coalesce(auth.jwt()->>'aal', 'aal1');
  v_mfa_verified boolean := false;
  v_has_mfa_factor boolean := false;
  v_platform_role text := null;
  v_is_platform_owner boolean := false;
  v_is_super_admin boolean := false;
  v_orgs jsonb := '[]'::jsonb;
  v_selected jsonb := null;
  v_org_id uuid := null;
  v_org_role text := null;
  v_legacy_role text := null;
  v_raw_corp_role text := null;
  v_perms jsonb := '[]'::jsonb;
  v_pending_app jsonb := null;
  v_is_guarantor boolean := false;
  v_default_route text := '/login';
  v_org_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select
    lower(u.email),
    (u.email_confirmed_at is not null),
    ((to_jsonb(u)->>'banned_until') is not null and (to_jsonb(u)->>'banned_until')::timestamptz > now()),
    ((to_jsonb(u)->>'deleted_at') is not null),
    coalesce(nullif(btrim(coalesce(to_jsonb(u)->'raw_user_meta_data'->>'full_name', '')), ''), split_part(coalesce(u.email, ''), '@', 1), 'User')
  into v_email, v_email_confirmed, v_banned, v_deleted, v_meta_name
  from auth.users u
  where u.id = v_uid;

  if not found then
    raise exception 'Authenticated user record not found' using errcode = '42501';
  end if;

  select * into v_profile from public.user_profiles where id = v_uid;
  if coalesce(v_profile.status, 'active') = 'suspended' or v_banned or v_deleted then
    v_account_status := 'suspended';
  end if;

  if to_regclass('auth.mfa_factors') is not null then
    execute 'select exists (select 1 from auth.mfa_factors f where f.user_id = $1 and f.status = ''verified'')'
      into v_has_mfa_factor
      using v_uid;
  end if;
  v_mfa_verified := (v_aal = 'aal2');

  -- Never emit privileged roles or permissions if suspended or awaiting MFA verification.
  if v_account_status = 'suspended' then
    return jsonb_build_object(
      'user_id', v_uid,
      'email', v_email,
      'email_verified', v_email_confirmed,
      'full_name', coalesce(nullif(v_profile.full_name, ''), v_meta_name),
      'phone', v_profile.phone,
      'avatar_url', v_profile.avatar_url,
      'account_status', 'suspended',
      'suspension_reason', v_profile.suspension_reason,
      'platform_role', null,
      'is_platform_owner', false,
      'is_super_admin', false,
      'organization_id', null,
      'organization_role', null,
      'legacy_role', null,
      'organizations', '[]'::jsonb,
      'permissions', '[]'::jsonb,
      'pending_application', null,
      'is_guarantor', false,
      'requires_mfa', true,
      'mfa_verified', v_mfa_verified,
      'has_mfa_factor', v_has_mfa_factor,
      'default_route', '/access-denied'
    );
  end if;

  if not v_mfa_verified then
    return jsonb_build_object(
      'user_id', v_uid,
      'email', v_email,
      'email_verified', v_email_confirmed,
      'full_name', coalesce(nullif(v_profile.full_name, ''), v_meta_name),
      'phone', v_profile.phone,
      'avatar_url', v_profile.avatar_url,
      'account_status', v_account_status,
      'platform_role', null,
      'is_platform_owner', false,
      'is_super_admin', false,
      'organization_id', null,
      'organization_role', null,
      'legacy_role', null,
      'organizations', '[]'::jsonb,
      'permissions', '[]'::jsonb,
      'pending_application', null,
      'is_guarantor', false,
      'requires_mfa', true,
      'mfa_verified', false,
      'has_mfa_factor', v_has_mfa_factor,
      'default_route', '/mfa'
    );
  end if;

  -- Active verified platform role check (strictly from backend emilock_private.platform_admins).
  select pa.platform_role
  into v_platform_role
  from emilock_private.platform_admins pa
  where pa.actor = v_uid
    and pa.is_active = true
    and pa.revoked_at is null
  limit 1;

  v_is_platform_owner := coalesce(v_platform_role = 'platform_owner', false);
  v_is_super_admin := coalesce(v_platform_role in ('platform_owner', 'platform_admin'), false);

  -- Consolidate active organization memberships across corporate_private.memberships & public.members without privilege escalation.
  with combined_orgs as (
    select
      coalesce(cm.company_id, pm.shop) as org_id,
      s.name as org_name,
      s.branches as branches,
      s.management_mode as management_mode,
      cm.role as corp_role,
      pm.role as member_role,
      corporate_private.resolve_canonical_org_role(cm.role, pm.role) as canonical_role,
      coalesce(c.state, 'active') as org_state,
      coalesce(pe.salesteam_enabled, true) as salesteam_enabled,
      coalesce(pe.safety_guard_enabled, s.management_mode = 'corporate_mdm') as safety_guard_enabled,
      coalesce(pe.family_guard_deferred, true) as family_guard_deferred
    from public.shops s
    left join corporate_private.memberships cm
      on cm.company_id = s.id and cm.actor_id = v_uid and cm.revoked_at is null
    left join public.members pm
      on pm.shop = s.id and pm.actor = v_uid
    left join corporate_private.companies c
      on c.company_id = s.id
    left join corporate_private.product_entitlements pe
      on pe.company_id = s.id
    where (cm.actor_id is not null or pm.actor is not null)
      and coalesce(c.state, 'active') = 'active'
  )
  select
    coalesce(jsonb_agg(
      jsonb_build_object(
        'organization_id', org_id,
        'organization_name', org_name,
        'branches', branches,
        'management_mode', management_mode,
        'role', canonical_role,
        'corp_role', corp_role,
        'legacy_role', coalesce(member_role,
          case canonical_role
            when 'company_owner' then 'owner'
            when 'accountant' then 'cashier'
            else 'clerk'
          end
        ),
        'status', org_state,
        'product_entitlements', jsonb_build_object(
          'salesteam_enabled', salesteam_enabled,
          'safety_guard_enabled', safety_guard_enabled,
          'family_guard_deferred', family_guard_deferred
        )
      )
      order by org_name, org_id
    ), '[]'::jsonb),
    count(*)
  into v_orgs, v_org_count
  from combined_orgs;

  -- Choose active organization if explicitly requested (and authorized) OR single membership.
  if p_organization_id is not null then
    select elem into v_selected
    from jsonb_array_elements(v_orgs) elem
    where (elem->>'organization_id')::uuid = p_organization_id
    limit 1;
  elsif v_org_count = 1 then
    v_selected := v_orgs->0;
  end if;

  if v_selected is not null then
    v_org_id := (v_selected->>'organization_id')::uuid;
    v_org_role := v_selected->>'role';
    v_legacy_role := v_selected->>'legacy_role';
    v_raw_corp_role := v_selected->>'corp_role';

    if v_raw_corp_role is not null then
      select coalesce(jsonb_agg(rp.permission order by rp.permission), '[]'::jsonb)
      into v_perms
      from corporate_private.role_permissions rp
      where rp.role = v_raw_corp_role;
    elsif v_legacy_role = 'owner' then
      select coalesce(jsonb_agg(rp.permission order by rp.permission), '[]'::jsonb)
      into v_perms
      from corporate_private.role_permissions rp
      where rp.role = 'company_owner';
    elsif v_legacy_role = 'cashier' then
      select coalesce(jsonb_agg(rp.permission order by rp.permission), '[]'::jsonb)
      into v_perms
      from corporate_private.role_permissions rp
      where rp.role = 'accountant';
    elsif v_legacy_role = 'clerk' then
      select coalesce(jsonb_agg(rp.permission order by rp.permission), '[]'::jsonb)
      into v_perms
      from corporate_private.role_permissions rp
      where rp.role = 'asset_manager';
    end if;
  end if;

  -- Pending or latest company application when no active org is resolved.
  select jsonb_build_object(
    'id', ca.id,
    'display_name', ca.display_name,
    'legal_name', ca.legal_name,
    'state', ca.state,
    'submitted_at', ca.submitted_at,
    'company_id', ca.company_id
  )
  into v_pending_app
  from corporate_private.company_applications ca
  where ca.applicant_id = v_uid
    and ca.state in ('submitted', 'under_review', 'additional_information_required')
  order by ca.submitted_at desc
  limit 1;

  select exists (
    select 1 from emilock_private.guarantor_accounts ga where ga.account = v_uid
  ) into v_is_guarantor;

  -- Centralized backend route priority (Section 12).
  if v_is_super_admin then
    v_default_route := '/super-admin';
  elsif v_org_count > 1 and v_org_id is null then
    v_default_route := '/select-organization';
  elsif v_org_role in ('company_owner', 'company_admin') then
    v_default_route := '/dashboard';
  elsif v_org_id is not null or v_org_count >= 1 then
    v_default_route := '/workspace';
  elsif v_pending_app is not null then
    v_default_route := '/pending-approval';
  else
    v_default_route := '/onboarding';
  end if;

  return jsonb_build_object(
    'user_id', v_uid,
    'email', v_email,
    'email_verified', v_email_confirmed,
    'full_name', coalesce(nullif(v_profile.full_name, ''), v_meta_name),
    'phone', v_profile.phone,
    'avatar_url', v_profile.avatar_url,
    'account_status', v_account_status,
    'platform_role', v_platform_role,
    'is_platform_owner', v_is_platform_owner,
    'is_super_admin', v_is_super_admin,
    'organization_id', v_org_id,
    'organization_role', v_org_role,
    'legacy_role', v_legacy_role,
    'organizations', v_orgs,
    'permissions', v_perms,
    'pending_application', v_pending_app,
    'is_guarantor', v_is_guarantor,
    'requires_mfa', true,
    'mfa_verified', true,
    'has_mfa_factor', v_has_mfa_factor,
    'default_route', v_default_route
  );
end $$;
revoke all on function public.get_my_access_context(uuid) from public, anon;
grant execute on function public.get_my_access_context(uuid) to authenticated;

-- 5. Platform owner admin delegation & listing (backend-only, never self-modifiable)
create or replace function public.platform_list_admins()
returns table(
  actor uuid,
  email text,
  full_name text,
  platform_role text,
  is_active boolean,
  granted_at timestamptz,
  updated_at timestamptz,
  revoked_at timestamptz,
  note text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  return query
    select
      pa.actor,
      coalesce(up.email, lower(u.email)) as email,
      coalesce(nullif(up.full_name, ''), split_part(coalesce(u.email, ''), '@', 1), 'Admin') as full_name,
      pa.platform_role,
      pa.is_active,
      pa.granted_at,
      pa.updated_at,
      pa.revoked_at,
      pa.note
    from emilock_private.platform_admins pa
    left join public.user_profiles up on up.id = pa.actor
    left join auth.users u on u.id = pa.actor
    order by (pa.platform_role = 'platform_owner') desc, pa.granted_at asc;
end $$;
revoke all on function public.platform_list_admins() from public, anon;
grant execute on function public.platform_list_admins() to authenticated;

create or replace function public.platform_manage_admin(
  p_target_user uuid,
  p_role text,
  p_active boolean,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not public.is_platform_owner() then
    raise exception 'Platform owner required' using errcode = '42501';
  end if;
  if p_target_user is null or p_target_user = v_uid then
    raise exception 'Cannot modify your own platform role' using errcode = '42501';
  end if;
  if p_role not in ('platform_admin') then
    raise exception 'Delegated platform role must be platform_admin' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'Provide a reason (5-500 chars)' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users where id = p_target_user) then
    raise exception 'Target user does not exist' using errcode = '22023';
  end if;

  insert into emilock_private.platform_admins (
    actor, platform_role, is_active, granted_by, granted_at, updated_at, revoked_at, revocation_reason, note
  ) values (
    p_target_user, p_role, p_active, v_uid, now(), now(),
    case when p_active then null else now() end,
    case when p_active then null else btrim(p_reason) end,
    btrim(p_reason)
  )
  on conflict (actor) do update set
    platform_role = case when emilock_private.platform_admins.platform_role = 'platform_owner' then 'platform_owner' else excluded.platform_role end,
    is_active = excluded.is_active,
    updated_at = now(),
    revoked_at = case when excluded.is_active then null else now() end,
    revocation_reason = case when excluded.is_active then null else btrim(p_reason) end;

  insert into corporate_private.platform_admin_audit (target_actor, platform_role, action, actor_id, reason)
  values (
    p_target_user,
    p_role,
    case when p_active then 'granted' else 'revoked' end,
    v_uid,
    btrim(p_reason)
  );
end $$;
revoke all on function public.platform_manage_admin(uuid, text, boolean, text) from public, anon;
grant execute on function public.platform_manage_admin(uuid, text, boolean, text) to authenticated;

-- 6. Ensure approved companies receive default product_entitlements immediately on approval.
create or replace function public.corporate_review_company_application(p_application uuid, p_state text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform reviewer required' using errcode = '42501';
  end if;
  if p_state = 'approved' and not exists (
    select from corporate_private.company_application_details where application_id = p_application
  ) then
    raise exception 'Application verification details are required to approve' using errcode = '22023';
  end if;

  v_company := corporate_private.corporate_review_company_application(p_application, p_state, p_reason);

  if p_state = 'approved' and v_company is not null then
    insert into corporate_private.product_entitlements (
      company_id, salesteam_enabled, safety_guard_enabled, family_guard_deferred, updated_by
    ) values (
      v_company, true, true, true, auth.uid()
    )
    on conflict (company_id) do nothing;
  end if;

  return v_company;
end $$;
revoke all on function public.corporate_review_company_application(uuid, text, text) from public, anon, authenticated;
grant execute on function public.corporate_review_company_application(uuid, text, text) to authenticated;
