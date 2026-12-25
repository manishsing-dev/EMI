-- Add a corporate authorization boundary without changing existing clients or tenant IDs.
create schema corporate_private;
revoke all on schema corporate_private from public, anon, authenticated;
grant usage on schema corporate_private to authenticated;

create table corporate_private.companies (
  company_id uuid primary key references public.shops(id),
  state text not null default 'pending' check (state in ('pending', 'active', 'suspended'))
);

create table corporate_private.role_permissions (
  role text not null,
  permission text not null,
  primary key (role, permission)
);

insert into corporate_private.role_permissions (role, permission) values
  ('company_owner', 'organization.read'), ('company_owner', 'media.read'),
  ('company_admin', 'organization.read'), ('company_admin', 'media.read'),
  ('it_admin', 'organization.read'),
  ('hr_manager', 'organization.read'), ('hr_manager', 'media.read'),
  ('asset_manager', 'organization.read'),
  ('auditor', 'organization.read'),
  ('viewer', 'organization.read');

create table corporate_private.memberships (
  company_id uuid not null references corporate_private.companies(company_id),
  actor_id uuid not null references auth.users(id),
  role text not null check (role in (
    'company_owner', 'company_admin', 'it_admin', 'hr_manager', 'asset_manager', 'auditor', 'viewer'
  )),
  revoked_at timestamptz,
  primary key (company_id, actor_id)
);
create index corporate_memberships_actor_idx on corporate_private.memberships (actor_id, company_id);

alter table corporate_private.companies enable row level security;
alter table corporate_private.role_permissions enable row level security;
alter table corporate_private.memberships enable row level security;
revoke all on all tables in schema corporate_private from public, anon, authenticated;

create function corporate_private.has_company_permission(p_company uuid, p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false) and exists (
    select 1
    from corporate_private.memberships m
    join corporate_private.companies c on c.company_id = m.company_id
    join public.shops s on s.id = c.company_id
    join corporate_private.role_permissions p on p.role = m.role
    where m.company_id = p_company
      and m.actor_id = (select auth.uid())
      and m.revoked_at is null
      and c.state = 'active'
      and s.management_mode = 'corporate_mdm'
      and p.permission = p_permission
  )
$$;
revoke all on function corporate_private.has_company_permission(uuid, text) from public, anon, authenticated;
grant execute on function corporate_private.has_company_permission(uuid, text) to authenticated;

create table public.corporate_branches (
  company_id uuid not null references corporate_private.companies(company_id),
  id uuid not null default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  primary key (company_id, id),
  unique (company_id, name)
);

create table public.corporate_departments (
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  branch_id uuid not null,
  name text not null check (btrim(name) <> ''),
  primary key (company_id, id),
  foreign key (company_id, branch_id) references public.corporate_branches(company_id, id),
  unique (company_id, branch_id, name)
);

create table public.corporate_teams (
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  department_id uuid not null,
  name text not null check (btrim(name) <> ''),
  primary key (company_id, id),
  foreign key (company_id, department_id) references public.corporate_departments(company_id, id),
  unique (company_id, department_id, name)
);

alter table public.corporate_branches enable row level security;
alter table public.corporate_departments enable row level security;
alter table public.corporate_teams enable row level security;
revoke all on public.corporate_branches, public.corporate_departments, public.corporate_teams
  from public, anon, authenticated;
grant select on public.corporate_branches, public.corporate_departments, public.corporate_teams
  to authenticated;

create policy corporate_branch_read on public.corporate_branches for select to authenticated
  using (corporate_private.has_company_permission(company_id, 'organization.read'));
create policy corporate_department_read on public.corporate_departments for select to authenticated
  using (corporate_private.has_company_permission(company_id, 'organization.read'));
create policy corporate_team_read on public.corporate_teams for select to authenticated
  using (corporate_private.has_company_permission(company_id, 'organization.read'));

create function public.corporate_list_workspaces()
returns table (company_id uuid, company_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.name
  from corporate_private.memberships m
  join public.shops s on s.id = m.company_id
  where m.actor_id = (select auth.uid())
    and corporate_private.has_company_permission(m.company_id, 'organization.read')
  order by s.name, s.id
$$;
revoke all on function public.corporate_list_workspaces() from public, anon, authenticated;
grant execute on function public.corporate_list_workspaces() to authenticated;

-- Separate from corporate-media until existing objects and grants can be reconciled.
insert into storage.buckets (id, name, public)
values ('corporate-private-media', 'corporate-private-media', false);

create policy corporate_private_media_read on storage.objects for select to authenticated
  using (
    bucket_id = 'corporate-private-media'
    and corporate_private.has_company_permission(
      case when split_part(name, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
        then split_part(name, '/', 1)::uuid
      end,
      'media.read'
    )
  );
