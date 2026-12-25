create table corporate_private.seat_requests(
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references corporate_private.companies(company_id) on delete cascade,
  requested_by uuid not null references auth.users(id),
  seats integer not null check(seats between 1 and 100000),
  reason text not null check(length(btrim(reason)) between 5 and 500),
  created_at timestamptz not null default clock_timestamp(),
  state text not null default 'pending' check(state in ('pending','approved','declined')),
  reviewed_by uuid references auth.users(id), reviewed_at timestamptz, response text,
  allocation_id uuid references corporate_private.license_allocations(id)
);
create unique index corporate_pending_seats on corporate_private.seat_requests(company_id) where state='pending';
create index corporate_seat_requests_history on corporate_private.seat_requests(company_id,created_at desc);
alter table corporate_private.seat_requests enable row level security;
revoke all on corporate_private.seat_requests from public,anon,authenticated;

create function public.corporate_request_seats(p_company uuid,p_seats int,p_reason text)
returns uuid language plpgsql security definer set search_path='' as $$
declare request_id uuid;
begin
  if not corporate_private.has_company_permission(p_company,'organization.manage') then
    raise exception 'Company administration required' using errcode='42501'; end if;
  insert into corporate_private.seat_requests(company_id,requested_by,seats,reason)
    values(p_company,auth.uid(),p_seats,btrim(p_reason)) returning id into request_id;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
    values(p_company,auth.uid(),request_id,'license.requested');
  return request_id;
end $$;
create function public.corporate_seat_requests(p_company uuid default null)
returns table(id uuid,company_id uuid,company_name text,seats integer,reason text,created_at timestamptz,state text,response text)
language plpgsql stable security definer set search_path='' as $$
begin
  if p_company is null then
    if not corporate_private.is_platform_reviewer() then raise exception 'Platform review required' using errcode='42501'; end if;
  elsif not corporate_private.has_company_permission(p_company,'organization.manage') then
    raise exception 'Company administration required' using errcode='42501';
  end if;
  return query select r.id,r.company_id,s.name::text,r.seats,r.reason,r.created_at,r.state,r.response
    from corporate_private.seat_requests r join public.shops s on s.id=r.company_id
    where (p_company is null and r.state='pending') or r.company_id=p_company
    order by r.created_at desc limit 50;
end $$;
create function public.corporate_review_seats(p_company uuid,p_request uuid,p_decision text,p_response text)
returns void language plpgsql security definer set search_path='' as $$
declare req corporate_private.seat_requests%rowtype; allocation uuid;
begin
  if not corporate_private.is_platform_reviewer() then raise exception 'Platform review required' using errcode='42501'; end if;
  if p_decision is null or p_decision not in ('monthly','annual','declined') or length(btrim(coalesce(p_response,''))) not between 5 and 500 then
    raise exception 'Review details required' using errcode='22023'; end if;
  select * into req from corporate_private.seat_requests where company_id=p_company and id=p_request and state='pending' for update;
  if not found or req.requested_by=auth.uid() then raise exception 'Pending independent request required' using errcode='42501'; end if;
  if p_decision<>'declined' then
    allocation:=public.corporate_allocate_term(p_company,req.seats,p_decision,p_response);
  end if;
  update corporate_private.seat_requests set reviewed_by=auth.uid(),reviewed_at=clock_timestamp(),
    response=btrim(p_response),allocation_id=allocation,state=case when allocation is null then 'declined' else 'approved' end
    where id=req.id;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
    values(p_company,auth.uid(),req.id,case when allocation is null then 'license.declined' else 'license.approved' end);
end $$;
revoke all on function public.corporate_request_seats(uuid,int,text),public.corporate_seat_requests(uuid),
  public.corporate_review_seats(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.corporate_request_seats(uuid,int,text),public.corporate_seat_requests(uuid),
  public.corporate_review_seats(uuid,uuid,text,text) to authenticated;
