insert into corporate_private.role_permissions(role, permission) values
  ('company_owner','asset.read'), ('company_admin','asset.read'),
  ('it_admin','asset.read'), ('asset_manager','asset.read'), ('auditor','asset.read'),
  ('company_owner','asset.manage'), ('company_admin','asset.manage'),
  ('it_admin','asset.manage'), ('asset_manager','asset.manage');

create table public.corporate_assets (
  company_id uuid not null references corporate_private.companies(company_id),
  id uuid not null default gen_random_uuid(),
  asset_tag text not null check (char_length(btrim(asset_tag)) between 1 and 100),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 160),
  branch_id uuid,
  created_at timestamptz not null default now(),
  primary key(company_id,id),
  unique(company_id,asset_tag),
  foreign key(company_id,branch_id) references public.corporate_branches(company_id,id)
);
create index corporate_assets_branch_idx on public.corporate_assets(company_id,branch_id);
alter table public.corporate_assets enable row level security;
revoke all on public.corporate_assets from public, anon, authenticated;
grant select on public.corporate_assets to authenticated;
create policy corporate_asset_read on public.corporate_assets for select to authenticated
using (corporate_private.has_company_permission(company_id,'asset.read'));

create function public.corporate_create_asset(p_company uuid, p_asset_tag text, p_display_name text, p_branch uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  asset uuid;
begin
  if not corporate_private.has_company_permission(p_company,'asset.manage') then
    raise exception 'Asset management permission required' using errcode = '42501';
  end if;
  insert into public.corporate_assets(company_id,asset_tag,display_name,branch_id)
  values (p_company,btrim(p_asset_tag),btrim(p_display_name),p_branch) returning id into asset;
  return asset;
end
$$;
revoke all on function public.corporate_create_asset(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.corporate_create_asset(uuid,text,text,uuid) to authenticated;

create table corporate_private.enrollment_reservations (
  company_id uuid not null,
  asset_id uuid not null,
  id uuid not null unique default gen_random_uuid(),
  requested_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key(company_id,asset_id),
  foreign key(company_id,asset_id) references public.corporate_assets(company_id,id),
  check (expires_at > created_at)
);
create index corporate_enrollment_reservations_actor_idx on corporate_private.enrollment_reservations(requested_by);
create index corporate_enrollment_reservations_expiry_idx on corporate_private.enrollment_reservations(company_id,expires_at);
alter table corporate_private.enrollment_reservations enable row level security;
revoke all on corporate_private.enrollment_reservations from public, anon, authenticated;

create function public.corporate_reserve_asset_enrollment(p_company uuid, p_asset uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  deadline timestamptz;
  reservation uuid;
  capacity bigint;
begin
  if not corporate_private.has_company_permission(p_company,'asset.manage') then
    raise exception 'Enrollment reservation permission required' using errcode = '42501';
  end if;
  perform 1 from corporate_private.companies where company_id = p_company for update;
  if not corporate_private.has_company_permission(p_company,'asset.manage') then
    raise exception 'Enrollment reservation permission required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.corporate_assets where company_id = p_company and id = p_asset) then
    raise exception 'Asset unavailable in this company' using errcode = '42501';
  end if;
  deadline := clock_timestamp();
  select id into reservation from corporate_private.enrollment_reservations
  where company_id = p_company and asset_id = p_asset and expires_at > deadline;
  if found then return reservation; end if;
  select coalesce(sum(seats), 0) into capacity from corporate_private.license_allocations
  where company_id = p_company and expires_at > deadline;
  if (select count(*) from corporate_private.enrollment_reservations
      where company_id = p_company and expires_at > deadline) >= capacity then
    raise exception 'No unreserved enrollment seats are available' using errcode = '22023';
  end if;
  insert into corporate_private.enrollment_reservations(company_id,asset_id,requested_by,created_at,expires_at)
  values (p_company,p_asset,auth.uid(),deadline,deadline + interval '15 minutes')
  on conflict (company_id,asset_id) do update set
    id = excluded.id, requested_by = excluded.requested_by, created_at = excluded.created_at, expires_at = excluded.expires_at
  returning id into reservation;
  return reservation;
end
$$;
revoke all on function public.corporate_reserve_asset_enrollment(uuid,uuid) from public, anon, authenticated;
grant execute on function public.corporate_reserve_asset_enrollment(uuid,uuid) to authenticated;
