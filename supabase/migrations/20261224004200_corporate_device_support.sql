create function public.corporate_device_support(p_identity uuid,p_credential text)
returns table(support_phone text,return_message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.corporate_device_profile(p_identity,p_credential);
  return query select settings.support_phone,settings.return_message
  from corporate_private.device_identities device
  join public.corporate_company_settings settings on settings.shop = device.company_id
  where device.id = p_identity;
end
$$;
revoke all on function public.corporate_device_support(uuid,text) from public, anon, authenticated;
grant execute on function public.corporate_device_support(uuid,text) to anon, authenticated;

create function public.corporate_list_company_members(p_company uuid)
returns table(actor_id uuid, email text, role text, revoked boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'membership.manage') then
    raise exception 'Membership management permission required' using errcode = '42501';
  end if;
  return query select m.actor_id,u.email::text,m.role,m.revoked_at is not null
  from corporate_private.memberships m join auth.users u on u.id=m.actor_id
  where m.company_id=p_company order by u.email,m.actor_id limit 100;
end
$$;
revoke all on function public.corporate_list_company_members(uuid) from public, anon, authenticated;
grant execute on function public.corporate_list_company_members(uuid) to authenticated;

create function public.corporate_change_company_member(p_company uuid,p_member uuid,p_role text,p_revoke boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'membership.manage') or p_member is not distinct from auth.uid() then
    raise exception 'Membership management permission required' using errcode = '42501';
  end if;
  if p_revoke is null or (not p_revoke and (p_role is null or p_role not in
     ('company_admin','it_admin','hr_manager','asset_manager','auditor','viewer'))) then
    raise exception 'Invalid membership change' using errcode = '22023';
  end if;
  update corporate_private.memberships m
  set role=case when p_revoke then m.role else p_role end,
    revoked_at=case when p_revoke then now() else null end
  where m.company_id=p_company and m.actor_id=p_member and m.role <> 'company_owner';
  if not found then raise exception 'Membership unavailable' using errcode = '42501'; end if;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
  values (p_company,auth.uid(),p_member,case when p_revoke then 'membership.revoked' else 'membership.role_set' end);
end
$$;
revoke all on function public.corporate_change_company_member(uuid,uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.corporate_change_company_member(uuid,uuid,text,boolean) to authenticated;
