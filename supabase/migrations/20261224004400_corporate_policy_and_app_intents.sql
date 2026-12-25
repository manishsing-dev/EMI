insert into corporate_private.role_permissions(role,permission) values
  ('company_owner','policy.manage'), ('company_admin','policy.manage'), ('it_admin','policy.manage');

create table corporate_private.policy_versions (
  company_id uuid not null references corporate_private.companies(company_id),
  id uuid not null default gen_random_uuid(),
  version integer not null check (version > 0),
  screen_capture_disabled boolean not null default false,
  camera_disabled boolean not null default false,
  published_by uuid not null references auth.users(id),
  published_at timestamptz not null default now(),
  primary key(company_id,id),
  unique(company_id,version)
);
create index corporate_policy_publisher_idx on corporate_private.policy_versions(published_by);

create table corporate_private.managed_app_intents (
  company_id uuid not null references corporate_private.companies(company_id),
  package_name text not null check (char_length(package_name) <= 200
    and package_name ~ '^[a-zA-Z][a-zA-Z0-9_]*([.][a-zA-Z][a-zA-Z0-9_]*)+$'),
  requested_action text not null check (requested_action in ('install','remove')),
  requested_by uuid not null references auth.users(id),
  requested_at timestamptz not null default now(),
  primary key(company_id,package_name)
);
create index corporate_managed_app_intent_actor_idx on corporate_private.managed_app_intents(requested_by);
alter table corporate_private.policy_versions enable row level security;
alter table corporate_private.managed_app_intents enable row level security;
revoke all on corporate_private.policy_versions, corporate_private.managed_app_intents from public, anon, authenticated;

create function public.corporate_publish_device_policy(p_company uuid,p_disable_screen_capture boolean,p_disable_camera boolean)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  published_version integer;
  policy uuid;
begin
  if not corporate_private.has_company_permission(p_company,'policy.manage') then
    raise exception 'Policy management permission required' using errcode = '42501';
  end if;
  perform 1 from corporate_private.companies where company_id = p_company for update;
  insert into corporate_private.policy_versions(company_id,version,screen_capture_disabled,camera_disabled,published_by)
  select p_company,coalesce(max(version),0)+1,p_disable_screen_capture,p_disable_camera,auth.uid()
  from corporate_private.policy_versions where company_id = p_company
  returning id, version into policy, published_version;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
  values (p_company,auth.uid(),policy,'policy.published');
  return published_version;
end
$$;
revoke all on function public.corporate_publish_device_policy(uuid,boolean,boolean) from public, anon, authenticated;
grant execute on function public.corporate_publish_device_policy(uuid,boolean,boolean) to authenticated;

create function public.corporate_request_managed_app_intent(p_company uuid,p_package text,p_action text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'policy.manage') then
    raise exception 'Managed app permission required' using errcode = '42501';
  end if;
  insert into corporate_private.managed_app_intents(company_id,package_name,requested_action,requested_by)
  values (p_company,btrim(p_package),p_action,auth.uid())
  on conflict (company_id,package_name) do update
  set requested_action = excluded.requested_action, requested_by = excluded.requested_by, requested_at = now();
  insert into corporate_private.workspace_activity(company_id,actor_id,action)
  values (p_company,auth.uid(),'managed_app.requested');
end
$$;
revoke all on function public.corporate_request_managed_app_intent(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_request_managed_app_intent(uuid,text,text) to authenticated;

create function public.corporate_management_requests(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'policy.manage') then
    raise exception 'Policy access unavailable' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'policy',(select jsonb_build_object('version',p.version,'screen_capture_disabled',p.screen_capture_disabled,
      'camera_disabled',p.camera_disabled) from corporate_private.policy_versions p
      where p.company_id=p_company order by p.version desc limit 1),
    'apps',coalesce((select jsonb_agg(row_to_json(a) order by a.requested_at desc) from (
      select package_name,requested_action,requested_at from corporate_private.managed_app_intents
      where company_id=p_company order by requested_at desc limit 50
    ) a),'[]'::jsonb)
  );
end
$$;
revoke all on function public.corporate_management_requests(uuid) from public, anon, authenticated;
grant execute on function public.corporate_management_requests(uuid) to authenticated;

create function public.corporate_device_desired_policy(p_identity uuid,p_credential text)
returns table(version integer,screen_capture_disabled boolean,camera_disabled boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.corporate_device_profile(p_identity,p_credential);
  return query select p.version,p.screen_capture_disabled,p.camera_disabled
  from corporate_private.device_identities d
  join corporate_private.policy_versions p on p.company_id=d.company_id
  where d.id=p_identity order by p.version desc limit 1;
end
$$;
revoke all on function public.corporate_device_desired_policy(uuid,text) from public, anon, authenticated;
grant execute on function public.corporate_device_desired_policy(uuid,text) to anon, authenticated;
