create function public.corporate_device_assignment_summary(p_identity uuid,p_credential text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  summary jsonb;
begin
  perform public.corporate_device_profile(p_identity,p_credential);
  select jsonb_build_object('employee_name',e.name,'employee_code',e.employee_code)
  into summary
  from corporate_private.device_identities d
  join public.corporate_asset_assignments a on a.company_id=d.company_id and a.asset_id=d.asset_id and a.returned_at is null
  join public.corporate_employees e on e.shop=a.company_id and e.id=a.employee_id and e.active
  where d.id=p_identity;
  return summary;
end
$$;
revoke all on function public.corporate_device_assignment_summary(uuid,text) from public, anon, authenticated;
grant execute on function public.corporate_device_assignment_summary(uuid,text) to anon, authenticated;

create or replace function public.corporate_device_snapshot(p_identity uuid,p_credential text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  profile jsonb;
begin
  profile := public.corporate_device_profile(p_identity,p_credential);
  return jsonb_build_object(
    'profile', profile,
    'assignment', public.corporate_device_assignment_summary(p_identity,p_credential),
    'disclosure', (select to_jsonb(d) from public.corporate_device_disclosure(p_identity,p_credential) d),
    'policy', (select to_jsonb(p) from public.corporate_device_desired_policy(p_identity,p_credential) p),
    'support', (select to_jsonb(s) from public.corporate_device_support(p_identity,p_credential) s)
  );
end
$$;
