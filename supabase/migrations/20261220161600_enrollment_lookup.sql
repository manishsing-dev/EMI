create function emilock_private.lookup_device_enrollment(p_shop uuid, p_reference uuid)
returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
  select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;

 return (
  select jsonb_build_object('customer', registration.customer, 'device', registration.device)
  from emilock_private.device_enrollments registration
  where registration.shop=p_shop and registration.id=p_reference
 );
end $$;

create function public.lookup_device_enrollment(p_shop uuid, p_reference uuid)
returns jsonb
language sql stable security invoker set search_path='' as $$
 select emilock_private.lookup_device_enrollment(p_shop,p_reference)
$$;

revoke execute on function public.lookup_device_enrollment(uuid,uuid),
 emilock_private.lookup_device_enrollment(uuid,uuid) from public,anon;
grant execute on function public.lookup_device_enrollment(uuid,uuid),
 emilock_private.lookup_device_enrollment(uuid,uuid) to authenticated;
