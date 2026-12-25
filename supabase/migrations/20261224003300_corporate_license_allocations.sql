create table corporate_private.license_allocations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references corporate_private.companies(company_id),
  allocated_by uuid not null references auth.users(id),
  seats integer not null check (seats between 1 and 100000),
  allocated_at timestamptz not null default now(),
  expires_at timestamptz not null,
  reason text not null check (char_length(btrim(reason)) between 5 and 500),
  check (expires_at > allocated_at)
);
create index corporate_license_company_expiry_idx on corporate_private.license_allocations(company_id, expires_at);
create index corporate_license_allocated_by_idx on corporate_private.license_allocations(allocated_by);
alter table corporate_private.license_allocations enable row level security;
revoke all on corporate_private.license_allocations from public, anon, authenticated;

create function public.corporate_allocate_licenses(p_company uuid, p_seats integer, p_expires_at timestamptz, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  allocation uuid;
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  perform 1 from corporate_private.companies c join public.shops s on s.id = c.company_id
  where c.company_id = p_company and c.state = 'active' and s.management_mode = 'corporate_mdm'
  for update of c;
  if not found then raise exception 'Company unavailable for allocation' using errcode = '22023'; end if;
  insert into corporate_private.license_allocations(company_id, allocated_by, seats, expires_at, reason)
  values (p_company, auth.uid(), p_seats, p_expires_at, p_reason)
  returning id into allocation;
  return allocation;
end
$$;
revoke all on function public.corporate_allocate_licenses(uuid,integer,timestamptz,text) from public, anon, authenticated;
grant execute on function public.corporate_allocate_licenses(uuid,integer,timestamptz,text) to authenticated;

create function public.corporate_license_totals(p_company uuid)
returns table (allocated_seats bigint, expired_seats bigint, next_expiration timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.is_platform_reviewer()
    and not corporate_private.has_company_permission(p_company, 'organization.read')
  then raise exception 'License data unavailable' using errcode = '42501'; end if;
  return query select
    coalesce(sum(l.seats) filter (where l.expires_at > now()), 0),
    coalesce(sum(l.seats) filter (where l.expires_at <= now()), 0),
    min(l.expires_at) filter (where l.expires_at > now())
  from corporate_private.license_allocations l where l.company_id = p_company;
end
$$;
revoke all on function public.corporate_license_totals(uuid) from public, anon, authenticated;
grant execute on function public.corporate_license_totals(uuid) to authenticated;
