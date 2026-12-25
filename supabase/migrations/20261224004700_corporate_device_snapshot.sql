-- Fetch a consistent device view with one PostgREST request and no shared cache.
create function public.corporate_device_snapshot(p_identity uuid,p_credential text)
returns jsonb language plpgsql stable security invoker set search_path = '' as $$
declare
  profile jsonb;
begin
  profile := public.corporate_device_profile(p_identity,p_credential);
  return jsonb_build_object(
    'profile', profile,
    'disclosure', (select to_jsonb(d) from public.corporate_device_disclosure(p_identity,p_credential) d),
    'policy', (select to_jsonb(p) from public.corporate_device_desired_policy(p_identity,p_credential) p),
    'support', (select to_jsonb(s) from public.corporate_device_support(p_identity,p_credential) s)
  );
end
$$;
revoke all on function public.corporate_device_snapshot(uuid,text) from public, anon, authenticated;
grant execute on function public.corporate_device_snapshot(uuid,text) to anon, authenticated;
