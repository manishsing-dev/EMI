alter table corporate_private.license_allocations add column term text not null default 'custom'
  check(term in ('custom','monthly','annual'));

create function public.corporate_allocate_term(p_company uuid,p_seats integer,p_term text,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare allocation uuid;
begin
  if p_term is null or p_term not in ('monthly','annual') then
    raise exception 'Invalid license term' using errcode='22023';
  end if;
  allocation := public.corporate_allocate_licenses(p_company,p_seats,
    now()+case when p_term='monthly' then interval '1 month' else interval '1 year' end,p_reason);
  update corporate_private.license_allocations set term=p_term where company_id=p_company and id=allocation;
  return allocation;
end $$;
revoke all on function public.corporate_allocate_term(uuid,integer,text,text) from public,anon,authenticated;
grant execute on function public.corporate_allocate_term(uuid,integer,text,text) to authenticated;

create function public.corporate_license_usage(p_company uuid)
returns table(allocated_seats bigint,expired_seats bigint,next_expiration timestamptz,
  enrolled bigint,reserved bigint,monthly bigint,annual bigint,custom_seats bigint)
language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.is_platform_reviewer() and not corporate_private.has_company_permission(p_company,'organization.read')
    then raise exception 'License data unavailable' using errcode='42501'; end if;
  return query select
    coalesce(sum(seats) filter(where expires_at>now()),0),
    coalesce(sum(seats) filter(where expires_at<=now()),0),
    min(expires_at) filter(where expires_at>now()),
    (select count(*) from corporate_private.device_identities where company_id=p_company and revoked_at is null),
    (select count(*) from corporate_private.enrollment_reservations where company_id=p_company and expires_at>now()),
    coalesce(sum(seats) filter(where expires_at>now() and term='monthly'),0),
    coalesce(sum(seats) filter(where expires_at>now() and term='annual'),0),
    coalesce(sum(seats) filter(where expires_at>now() and term='custom'),0)
  from corporate_private.license_allocations where company_id=p_company;
end $$;
revoke all on function public.corporate_license_usage(uuid) from public,anon,authenticated;
grant execute on function public.corporate_license_usage(uuid) to authenticated;
