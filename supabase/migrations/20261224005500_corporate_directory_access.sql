create function corporate_private.is_saas_company(p_company uuid)
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select from corporate_private.companies where company_id=p_company)
$$;
revoke all on function corporate_private.is_saas_company(uuid) from public,anon,authenticated;
grant execute on function corporate_private.is_saas_company(uuid) to authenticated;
create policy saas_directory_boundary on public.corporate_employees as restrictive for select to authenticated
  using (not corporate_private.is_saas_company(shop));

create function public.corporate_directory_access(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'organization.read') then
    raise exception 'Company access required' using errcode='42501';
  end if;
  return jsonb_build_object('scoped',exists(
    select from corporate_private.memberships where company_id=p_company and actor_id=auth.uid()
      and role='viewer' and revoked_at is null and num_nonnulls(directory_branch,directory_department)=1),
    'viewers',case when corporate_private.has_company_permission(p_company,'membership.manage') then (
      select coalesce(jsonb_agg(v),'[]'::jsonb) from (
        select m.actor_id,u.email,m.directory_branch,m.directory_department
          from corporate_private.memberships m join auth.users u on u.id=m.actor_id
          where m.company_id=p_company and m.role='viewer' and m.revoked_at is null
          order by u.email,m.actor_id limit 100
      ) v) else '[]'::jsonb end);
end $$;
revoke all on function public.corporate_directory_access(uuid) from public,anon,authenticated;
grant execute on function public.corporate_directory_access(uuid) to authenticated;
