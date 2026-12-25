create table corporate_private.app_observations(
  company_id uuid not null, identity_id uuid not null, package_name text not null,
  installed boolean not null, observed_at timestamptz not null,
  primary key(company_id,identity_id,package_name),
  foreign key(company_id,identity_id) references corporate_private.device_identities(company_id,id),
  foreign key(company_id,package_name) references corporate_private.managed_app_intents(company_id,package_name)
);
create index app_observations_package on corporate_private.app_observations(company_id,package_name,observed_at desc);
alter table corporate_private.app_observations enable row level security;
revoke all on corporate_private.app_observations from public,anon,authenticated;

create function corporate_private.observe_managed_app(p_company uuid,p_identity uuid,p_reference text,p_package text,p_installed boolean,p_observed_at timestamptz)
returns void language plpgsql security definer set search_path='' as $$
begin
  insert into corporate_private.app_observations(company_id,identity_id,package_name,installed,observed_at)
    select d.company_id,d.id,i.package_name,p_installed,p_observed_at from corporate_private.device_identities d
    join corporate_private.managed_app_intents i on i.company_id=d.company_id and i.package_name=p_package
    where d.company_id=p_company and d.id=p_identity and d.provider_device_reference=p_reference and d.revoked_at is null
      and p_observed_at between greatest(d.issued_at,i.requested_at) and clock_timestamp()
  on conflict(company_id,identity_id,package_name) do update set installed=excluded.installed,observed_at=excluded.observed_at
    where excluded.observed_at>corporate_private.app_observations.observed_at;
  if not found then raise exception 'Stale or invalid provider evidence' using errcode='42501'; end if;
end $$;
revoke all on function corporate_private.observe_managed_app(uuid,uuid,text,text,boolean,timestamptz) from public,anon,authenticated;

create or replace function public.corporate_management_requests(p_company uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'policy.manage') then
    raise exception 'Policy access unavailable' using errcode='42501'; end if;
  return jsonb_build_object(
    'policy',(select jsonb_build_object('version',p.version,'screen_capture_disabled',p.screen_capture_disabled,
      'camera_disabled',p.camera_disabled) from corporate_private.policy_versions p
      where p.company_id=p_company order by p.version desc limit 1),
    'devices',(select count(*) from corporate_private.device_identities where company_id=p_company and revoked_at is null),
    'apps',coalesce((select jsonb_agg(to_jsonb(a) order by a.requested_at desc) from (
      select i.package_name,i.requested_action,i.requested_at,e.confirmed,e.observed,e.last_seen
      from (select * from corporate_private.managed_app_intents where company_id=p_company order by requested_at desc limit 50) i
      cross join lateral (
        select count(*) filter(where o.installed=(i.requested_action='install')) confirmed,
          count(*) observed,max(o.observed_at) last_seen from corporate_private.app_observations o
          join corporate_private.device_identities d on d.company_id=o.company_id and d.id=o.identity_id and d.revoked_at is null
          where o.company_id=i.company_id and o.package_name=i.package_name and o.observed_at>=i.requested_at
      ) e
    ) a),'[]'::jsonb)
  );
end $$;

create or replace function public.corporate_device_snapshot(p_identity uuid,p_credential text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  profile jsonb:=public.corporate_device_profile(p_identity,p_credential);
  evidence jsonb;
  accent text;
begin
  select s.accent_color,case when r.identity_id is not null then jsonb_build_object(
    'outcome',r.outcome,'observed_at',r.observed_at,'version',p.version) end
    into accent,evidence from corporate_private.device_identities d
    left join public.corporate_company_settings s on s.shop=d.company_id
    left join lateral (select id,version from corporate_private.policy_versions
      where company_id=d.company_id order by version desc limit 1) p on true
    left join corporate_private.device_policy_receipts r on r.company_id=d.company_id and r.identity_id=d.id and r.policy_id=p.id
    where d.id=p_identity;
  return jsonb_build_object(
    'profile',profile,'accent',accent,'evidence',evidence,'checked_at',statement_timestamp(),
    'assignment',public.corporate_device_assignment_summary(p_identity,p_credential),
    'disclosure',(select to_jsonb(d) from public.corporate_device_disclosure(p_identity,p_credential) d),
    'policy',(select to_jsonb(p) from public.corporate_device_desired_policy(p_identity,p_credential) p),
    'support',(select to_jsonb(s) from public.corporate_device_support(p_identity,p_credential) s)
  );
end $$;
revoke all on function public.corporate_device_snapshot(uuid,text) from public,anon,authenticated;
grant execute on function public.corporate_device_snapshot(uuid,text) to anon,authenticated;
