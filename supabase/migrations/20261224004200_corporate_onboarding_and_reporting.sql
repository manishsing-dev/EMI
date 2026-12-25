insert into corporate_private.role_permissions(role,permission) values
  ('company_owner','onboarding.manage'), ('company_admin','onboarding.manage'),
  ('company_owner','report.read'), ('company_admin','report.read'), ('auditor','report.read');

create table corporate_private.onboarding_progress (
  company_id uuid primary key references corporate_private.companies(company_id),
  current_step text not null check (current_step in ('profile','organization','people','assets','disclosure','review')),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table corporate_private.onboarding_progress enable row level security;
revoke all on corporate_private.onboarding_progress from public, anon, authenticated;

create function public.corporate_onboarding(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  progress corporate_private.onboarding_progress%rowtype;
begin
  if not corporate_private.has_company_permission(p_company,'onboarding.manage') then
    raise exception 'Onboarding permission required' using errcode = '42501';
  end if;
  select * into progress from corporate_private.onboarding_progress where company_id = p_company;
  return jsonb_build_object(
    'step',coalesce(progress.current_step,'profile'),
    'completed_at',progress.completed_at,
    'membership_manage',corporate_private.has_company_permission(p_company,'membership.manage'),
    'profile',exists (select from public.corporate_company_settings where shop = p_company and support_phone <> ''),
    'organization',exists (select from public.corporate_branches where company_id = p_company),
    'people',exists (select from public.corporate_employees where shop = p_company and active),
    'assets',exists (select from public.corporate_assets where company_id = p_company),
    'disclosure',exists (select from corporate_private.disclosures where company_id = p_company)
  );
end
$$;
revoke all on function public.corporate_onboarding(uuid) from public, anon, authenticated;
grant execute on function public.corporate_onboarding(uuid) to authenticated;

create function public.corporate_save_onboarding(p_company uuid, p_step text, p_complete boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
begin
  if not corporate_private.has_company_permission(p_company,'onboarding.manage') then
    raise exception 'Onboarding permission required' using errcode = '42501';
  end if;
  perform 1 from corporate_private.companies where company_id = p_company for update;
  snapshot := public.corporate_onboarding(p_company);
  if p_complete and (p_step is distinct from 'review' or not (
    (snapshot->>'profile')::boolean and (snapshot->>'organization')::boolean
    and (snapshot->>'people')::boolean and (snapshot->>'assets')::boolean
    and (snapshot->>'disclosure')::boolean
  )) then raise exception 'Required onboarding steps are incomplete' using errcode = '22023'; end if;
  insert into corporate_private.onboarding_progress(company_id,current_step,completed_at)
  values (p_company,p_step,case when p_complete then now() end)
  on conflict (company_id) do update set current_step = excluded.current_step,
    updated_at = now(), completed_at = coalesce(corporate_private.onboarding_progress.completed_at,excluded.completed_at);
  return public.corporate_onboarding(p_company);
end
$$;
revoke all on function public.corporate_save_onboarding(uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.corporate_save_onboarding(uuid,text,boolean) to authenticated;

create function public.corporate_operations_report(p_company uuid)
returns table(asset_tag text, device_name text, branch_name text, assigned boolean, enrollment_state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'report.read') then
    raise exception 'Report permission required' using errcode = '42501';
  end if;
  return query select a.asset_tag,a.display_name,b.name,
    exists (select from public.corporate_asset_assignments x
      where x.company_id = a.company_id and x.asset_id = a.id and x.returned_at is null),
    case
      when exists (select from corporate_private.device_identities d
        where d.company_id = a.company_id and d.asset_id = a.id and d.revoked_at is null) then 'enrolled'
      when exists (select from corporate_private.enrollment_reservations r
        where r.company_id = a.company_id and r.asset_id = a.id and r.expires_at > now()) then 'reserved'
      else 'inventory'
    end
  from public.corporate_assets a
  left join public.corporate_branches b on b.company_id = a.company_id and b.id = a.branch_id
  where a.company_id = p_company order by a.asset_tag limit 1000;
end
$$;
revoke all on function public.corporate_operations_report(uuid) from public, anon, authenticated;
grant execute on function public.corporate_operations_report(uuid) to authenticated;

create function public.corporate_workspace_notices(p_company uuid)
returns table(kind text, item_count bigint, earliest timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'organization.read') then
    raise exception 'Company notices unavailable' using errcode = '42501';
  end if;
  return query
  select 'licenses_expiring'::text,count(*),min(l.expires_at) from corporate_private.license_allocations l
  where l.company_id = p_company and l.expires_at > now() and l.expires_at <= now() + interval '30 days'
  having count(*) > 0;
end
$$;
revoke all on function public.corporate_workspace_notices(uuid) from public, anon, authenticated;
grant execute on function public.corporate_workspace_notices(uuid) to authenticated;
