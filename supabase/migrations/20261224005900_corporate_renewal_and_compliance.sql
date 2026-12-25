alter table corporate_private.license_allocations add column revision integer not null default 1;
create table corporate_private.license_changes (
  id uuid primary key default gen_random_uuid(),
  allocation_id uuid not null references corporate_private.license_allocations(id),
  actor_id uuid not null references auth.users(id),
  changed_at timestamptz not null default clock_timestamp(),
  previous_seats integer not null, seats integer not null,
  previous_expiry timestamptz not null, expires_at timestamptz not null,
  reason text not null check(length(btrim(reason)) between 5 and 500)
);
create index license_changes_history on corporate_private.license_changes(allocation_id,changed_at desc);
alter table corporate_private.license_changes enable row level security;
revoke all on corporate_private.license_changes from public,anon,authenticated;

create function public.corporate_allocation_page(p_company uuid,p_after uuid default null)
returns table(id uuid,term text,seats integer,expires_at timestamptz,revision integer,reason text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.is_platform_reviewer() then raise exception 'Platform access required' using errcode='42501'; end if;
  return query select l.id,l.term,l.seats,l.expires_at,l.revision,coalesce((
    select c.reason from corporate_private.license_changes c where c.allocation_id=l.id order by c.changed_at desc limit 1
  ),l.reason) from corporate_private.license_allocations l
    where l.company_id=p_company and (p_after is null or l.id>p_after) order by l.id limit 21;
end $$;

create function public.corporate_update_allocation(p_company uuid,p_id uuid,p_revision integer,p_seats integer,p_extend int,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare
  prior corporate_private.license_allocations%rowtype;
  expiry timestamptz;
  occupied bigint;
  capacity bigint;
  checked timestamptz;
begin
  if not corporate_private.is_platform_reviewer() then raise exception 'Platform access required' using errcode='42501'; end if;
  perform 1 from corporate_private.companies c join public.shops s on s.id=c.company_id
    where c.company_id=p_company and c.state='active' and s.management_mode='corporate_mdm' for update of c;
  if not found then raise exception 'Company unavailable' using errcode='42501'; end if;
  select * into prior from corporate_private.license_allocations
    where company_id=p_company and id=p_id and revision=p_revision for update;
  if not found then raise exception 'Allocation changed or unavailable' using errcode='40001'; end if;
  checked:=clock_timestamp();
  if p_extend is null or p_extend not in (0,1,12) or p_seats is null or p_seats not between 1 and 100000
    or (p_extend=0 and (prior.expires_at<=checked or prior.seats=p_seats)) then
    raise exception 'Choose a seat adjustment or a renewal' using errcode='22023'; end if;
  expiry:=greatest(checked,prior.expires_at)+make_interval(months=>p_extend);
  select coalesce(sum(seats),0)+p_seats into capacity from corporate_private.license_allocations
    where company_id=p_company and id<>p_id and expires_at>checked;
  occupied:=(select count(*) from corporate_private.device_identities where company_id=p_company and revoked_at is null)
    +(select count(*) from corporate_private.enrollment_reservations where company_id=p_company and expires_at>checked);
  if capacity<occupied then raise exception 'Seats below current usage' using errcode='22023'; end if;
  insert into corporate_private.license_changes(allocation_id,actor_id,previous_seats,seats,previous_expiry,expires_at,reason)
    values(p_id,auth.uid(),prior.seats,p_seats,prior.expires_at,expiry,btrim(p_reason));
  update corporate_private.license_allocations set seats=p_seats, expires_at=expiry,revision=revision+1,
    term=case p_extend when 1 then 'monthly' when 12 then 'annual' else term end where id=p_id and company_id=p_company;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
    values(p_company,auth.uid(),p_id,case when p_extend>0 then 'license.renewed' else 'license.adjusted' end);
end $$;

create function public.corporate_compliance_page(p_company uuid,p_after text default null,p_exceptions boolean default false)
returns table(asset_tag text,device_name text,enrollment text,policy_version integer,provider_status text,
  observed_at timestamptz,notice_version integer,acknowledgement text)
language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'report.read') then raise exception 'Report permission required' using errcode='42501'; end if;
  return query with latest as (
    select id,version from corporate_private.policy_versions where company_id=p_company order by version desc limit 1
  ), notice as (
    select id,version from corporate_private.disclosures where company_id=p_company order by version desc limit 1
  ), rows as (
    select a.asset_tag tag,a.display_name device,
      case when d.id is null then 'unbound' when d.expires_at<=now() then 'credential expired' else 'bound' end binding,
      p.version policy,case when p.id is null then 'no policy' else coalesce(r.outcome,'unconfirmed') end outcome,
      r.observed_at observed,n.version disclosure,
      case when x.id is null then 'unassigned' when n.id is null then 'no notice'
        when ack.acknowledged_at is null then 'pending' else 'acknowledged' end acceptance
    from public.corporate_assets a
    left join latest p on true left join notice n on true
    left join corporate_private.device_identities d on d.company_id=a.company_id and d.asset_id=a.id and d.revoked_at is null
    left join corporate_private.device_policy_receipts r on r.company_id=a.company_id and r.identity_id=d.id and r.policy_id=p.id
    left join public.corporate_asset_assignments x on x.company_id=a.company_id and x.asset_id=a.id and x.returned_at is null
    left join corporate_private.disclosure_acknowledgements ack on ack.company_id=a.company_id and ack.assignment_id=x.id and ack.disclosure_id=n.id
    where a.company_id=p_company and (p_after is null or a.asset_tag>p_after)
  ) select * from rows where not p_exceptions or binding<>'bound' or outcome<>'applied' or acceptance not in ('unassigned','acknowledged')
    order by tag limit 51;
end $$;
revoke all on function public.corporate_allocation_page(uuid,uuid),public.corporate_update_allocation(uuid,uuid,int,int,int,text),
  public.corporate_compliance_page(uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.corporate_allocation_page(uuid,uuid),public.corporate_update_allocation(uuid,uuid,int,int,int,text),
  public.corporate_compliance_page(uuid,text,boolean) to authenticated;
