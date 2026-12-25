create table corporate_private.report_schedules(
  company_id uuid primary key references corporate_private.companies(company_id) on delete cascade,
  cadence text not null check(cadence in ('daily','weekly','off')),
  next_run timestamptz
);
create index corporate_report_due on corporate_private.report_schedules(next_run) where next_run is not null;
create table corporate_private.fleet_reports(
  company_id uuid not null references corporate_private.companies(company_id) on delete cascade,
  generated_at timestamptz not null, metrics jsonb not null, primary key(company_id,generated_at)
);
alter table corporate_private.report_schedules enable row level security;
alter table corporate_private.fleet_reports enable row level security;
revoke all on corporate_private.report_schedules,corporate_private.fleet_reports from public,anon,authenticated;

create function corporate_private.generate_fleet_reports(p_company uuid default null)
returns int language plpgsql security definer set search_path='' as $$
declare
  job record;
  total int:=0;
  generated timestamptz;
begin
  for job in select t.company_id,t.cadence from corporate_private.report_schedules t
    join corporate_private.companies c on c.company_id=t.company_id and c.state='active'
    join public.shops s on s.id=c.company_id and s.management_mode='corporate_mdm'
    where t.next_run<=clock_timestamp() and (p_company is null or t.company_id=p_company)
    order by t.next_run limit 100 for update of t skip locked
  loop
    generated:=clock_timestamp();
    insert into corporate_private.fleet_reports(company_id,generated_at,metrics)
    select job.company_id,generated,jsonb_build_object(
      'assets',(select count(*) from public.corporate_assets where company_id=job.company_id),
      'assigned',(select count(*) from public.corporate_asset_assignments where company_id=job.company_id and returned_at is null),
      'bound',(select count(*) from corporate_private.device_identities where company_id=job.company_id and revoked_at is null),
      'expired_credentials',(select count(*) from corporate_private.device_identities where company_id=job.company_id and revoked_at is null and expires_at<=generated),
      'seats',(select coalesce(sum(seats),0) from corporate_private.license_allocations where company_id=job.company_id and expires_at>generated),
      'reserved',(select count(*) from corporate_private.enrollment_reservations where company_id=job.company_id and expires_at>generated)
    );
    update corporate_private.report_schedules set next_run=generated+
      case job.cadence when 'daily' then interval '1 day' else interval '7 days' end where company_id=job.company_id;
    total:=total+1;
  end loop;
  return total;
end $$;
revoke all on function corporate_private.generate_fleet_reports(uuid) from public,anon,authenticated;

create function public.corporate_schedule_reports(p_company uuid,p_cadence text)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'organization.manage') then
    raise exception 'Report configuration denied' using errcode='42501'; end if;
  insert into corporate_private.report_schedules(company_id,cadence,next_run)
    values(p_company,p_cadence,case when p_cadence<>'off' then clock_timestamp() end)
    on conflict(company_id) do update set cadence=excluded.cadence,next_run=excluded.next_run
    where corporate_private.report_schedules.cadence<>excluded.cadence;
  if found then
    perform corporate_private.generate_fleet_reports(p_company);
    insert into corporate_private.workspace_activity(company_id,actor_id,action)
      values(p_company,auth.uid(),'reports.'||p_cadence);
  end if;
end $$;
create function public.corporate_report_archive(p_company uuid,p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'report.read') then
    raise exception 'Report access denied' using errcode='42501'; end if;
  return jsonb_build_object(
    'schedule',(select jsonb_build_object('cadence',cadence,'next_run',next_run) from corporate_private.report_schedules where company_id=p_company),
    'reports',coalesce((select jsonb_agg(to_jsonb(r) order by generated_at desc) from (
      select generated_at,metrics from corporate_private.fleet_reports where company_id=p_company and (p_before is null or generated_at<p_before)
      order by generated_at desc limit 31) r),'[]'::jsonb)
  );
end $$;
revoke all on function public.corporate_schedule_reports(uuid,text),public.corporate_report_archive(uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.corporate_schedule_reports(uuid,text),public.corporate_report_archive(uuid,timestamptz) to authenticated;

create or replace function public.corporate_workspace_notices(p_company uuid)
returns table(kind text,item_count bigint,earliest timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'organization.read') then
    raise exception 'Company notices unavailable' using errcode='42501';
  end if;
  return query select 'licenses_expiring'::text,count(*),min(expires_at) from corporate_private.license_allocations
    where company_id=p_company and expires_at>now() and expires_at<=now()+interval '30 days' having count(*)>0;
  if corporate_private.has_company_permission(p_company,'asset.manage') then
    return query select 'credential_attention'::text,count(*),min(expires_at) from corporate_private.device_identities
      where company_id=p_company and revoked_at is null and expires_at<=now()+interval '7 days' having count(*)>0;
    return query select 'reservations'::text,count(*),min(expires_at) from corporate_private.enrollment_reservations
      where company_id=p_company and expires_at>now() having count(*)>0;
  end if;
  if corporate_private.has_company_permission(p_company,'support.manage') then
    return query select 'support_open'::text,count(*),min(updated_at) from corporate_private.support_cases
      where company_id=p_company and state='open' having count(*)>0;
  end if;
end $$;
-- Hosted PostgreSQL supplies pg_cron. Embedded databases still exercise snapshot generation.
do $schedule$
begin
  if exists (select from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('safety-guard-report-scheduler','*/15 * * * *','select corporate_private.generate_fleet_reports()');
  end if;
end $schedule$;
