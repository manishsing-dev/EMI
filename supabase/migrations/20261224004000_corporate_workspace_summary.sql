create function public.corporate_workspace_summary(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if not corporate_private.has_company_permission(p_company,'organization.read') then
    raise exception 'Workspace unavailable' using errcode = '42501';
  end if;
  result := jsonb_build_object(
    'organization_manage', corporate_private.has_company_permission(p_company,'organization.manage'),
    'asset_read', corporate_private.has_company_permission(p_company,'asset.read'),
    'asset_manage', corporate_private.has_company_permission(p_company,'asset.manage'),
    'employee_read', corporate_private.has_company_permission(p_company,'employee.read'),
    'employee_manage', corporate_private.has_company_permission(p_company,'employee.manage'),
    'disclosure_manage', corporate_private.has_company_permission(p_company,'disclosure.manage')
  );
  if (result->>'asset_read')::boolean then
    result := result || jsonb_build_object(
      'assets', (select count(*) from public.corporate_assets where company_id = p_company),
      'assigned', (select count(*) from public.corporate_asset_assignments where company_id = p_company and returned_at is null),
      'enrolled', (select count(*) from corporate_private.device_identities where company_id = p_company and revoked_at is null),
      'pending_enrollment', (select count(*) from corporate_private.enrollment_reservations where company_id = p_company and expires_at > now())
    );
  end if;
  if (result->>'employee_read')::boolean then
    result := result || jsonb_build_object(
      'employees', (select count(*) from public.corporate_employees where shop = p_company and active)
    );
  end if;
  return result;
end
$$;
revoke all on function public.corporate_workspace_summary(uuid) from public, anon, authenticated;
grant execute on function public.corporate_workspace_summary(uuid) to authenticated;
