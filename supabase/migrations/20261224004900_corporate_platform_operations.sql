create or replace function public.corporate_platform_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform reviewer required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'registered_companies',(select count(*) from corporate_private.companies),
    'active_companies',(select count(*) from corporate_private.companies where state='active'),
    'suspended_companies',(select count(*) from corporate_private.companies where state='suspended'),
    'pending_applications',(select count(*) from corporate_private.company_applications
      where state in ('submitted','under_review','additional_information_required')),
    'allocated_seats',(select coalesce(sum(seats),0) from corporate_private.license_allocations where expires_at > now()),
    'enrolled_devices',(select count(*) from corporate_private.device_identities where revoked_at is null),
    'reserved_seats',(select count(*) from corporate_private.enrollment_reservations where expires_at > now()),
    'upcoming_expirations',(select count(*) from corporate_private.license_allocations
      where expires_at > now() and expires_at <= now() + interval '30 days')
  );
end
$$;
revoke all on function public.corporate_platform_overview() from public, anon, authenticated;
grant execute on function public.corporate_platform_overview() to authenticated;

create or replace function public.corporate_platform_companies(p_after uuid default null)
returns table(company_id uuid,name text,state text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform reviewer required' using errcode = '42501';
  end if;
  return query select c.company_id,s.name,c.state
  from corporate_private.companies c join public.shops s on s.id=c.company_id
  where p_after is null or c.company_id > p_after
  order by c.company_id limit 50;
end
$$;
revoke all on function public.corporate_platform_companies(uuid) from public, anon, authenticated;
grant execute on function public.corporate_platform_companies(uuid) to authenticated;

create or replace function public.corporate_set_company_admin_state(p_company uuid,p_state text,p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  previous text;
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform reviewer required' using errcode = '42501';
  end if;
  if p_state is null or p_state not in ('active','suspended')
    or p_reason is null or char_length(btrim(p_reason)) not between 5 and 500
  then raise exception 'Provide a valid state and reason' using errcode = '22023'; end if;
  select c.state into previous from corporate_private.companies c join public.shops s on s.id=c.company_id
  where c.company_id=p_company and s.management_mode='corporate_mdm' for update of c;
  if previous is null or previous='pending' then
    raise exception 'Company unavailable for this change' using errcode = '42501';
  end if;
  if previous = p_state then return; end if;
  update corporate_private.companies set state=p_state where company_id=p_company;
  insert into corporate_private.company_admin_state_events(company_id,actor_id,previous_state,new_state,reason)
  values (p_company,auth.uid(),previous,p_state,btrim(p_reason));
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
  values (p_company,auth.uid(),p_company,'company.' || p_state);
end
$$;
revoke all on function public.corporate_set_company_admin_state(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_set_company_admin_state(uuid,text,text) to authenticated;

create table corporate_private.company_admin_state_events (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references corporate_private.companies(company_id),
  actor_id uuid not null references auth.users(id),
  previous_state text not null,
  new_state text not null,
  reason text not null,
  occurred_at timestamptz not null default now()
);
create index corporate_company_state_events_company_idx on corporate_private.company_admin_state_events(company_id,occurred_at desc);
create index corporate_company_state_events_actor_idx on corporate_private.company_admin_state_events(actor_id);
alter table corporate_private.company_admin_state_events enable row level security;
revoke all on corporate_private.company_admin_state_events from public, anon, authenticated;
