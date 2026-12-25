-- Add Super Admin platform RPCs used by corporate-platform.tsx and ensure
-- approved company owners are also added to public.members so they immediately
-- pass RLS and load their workspace in main.tsx.

create or replace function public.corporate_platform_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'registered_companies', (select count(*) from corporate_private.companies),
    'active_companies', (select count(*) from corporate_private.companies where state = 'active'),
    'suspended_companies', (select count(*) from corporate_private.companies where state = 'suspended'),
    'pending_applications', (select count(*) from corporate_private.company_applications where state in ('submitted', 'under_review', 'additional_information_required')),
    'allocated_seats', coalesce((select sum(seats) from corporate_private.license_allocations where expires_at > now()), 0),
    'enrolled_devices', (select count(*) from corporate_private.device_identities where revoked_at is null),
    'reserved_seats', (select count(*) from corporate_private.enrollment_reservations where expires_at > now()),
    'upcoming_expirations', (select count(*) from corporate_private.license_allocations where expires_at > now() and expires_at <= now() + interval '30 days')
  );
end $$;
revoke all on function public.corporate_platform_overview() from public, anon, authenticated;
grant execute on function public.corporate_platform_overview() to authenticated;

create or replace function public.corporate_platform_companies(p_after uuid default null)
returns table(company_id uuid, name text, state text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  return query
    select c.company_id, s.name, c.state
    from corporate_private.companies c
    join public.shops s on s.id = c.company_id
    where p_after is null or c.company_id > p_after
    order by c.company_id
    limit 50;
end $$;
revoke all on function public.corporate_platform_companies(uuid) from public, anon, authenticated;
grant execute on function public.corporate_platform_companies(uuid) to authenticated;

create or replace function public.corporate_set_company_admin_state(
  p_company uuid,
  p_state text,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform administrator required' using errcode = '42501';
  end if;
  if p_state not in ('active', 'suspended') then
    raise exception 'State must be active or suspended' using errcode = '22023';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'Provide a reason (5-500 chars)' using errcode = '22023';
  end if;
  update corporate_private.companies set state = p_state where company_id = p_company;
  if not found then
    raise exception 'Company not found' using errcode = '22023';
  end if;
end $$;
revoke all on function public.corporate_set_company_admin_state(uuid, text, text) from public, anon, authenticated;
grant execute on function public.corporate_set_company_admin_state(uuid, text, text) to authenticated;

-- Fix: when approving a company application, also insert the applicant into
-- public.members as 'owner' so main.tsx and 003000 RLS policies work immediately.
create or replace function public.corporate_review_company_application(p_application uuid, p_state text, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  application corporate_private.company_applications%rowtype;
  new_company uuid;
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform reviewer required' using errcode = '42501';
  end if;
  if p_reason is null or char_length(btrim(p_reason)) not between 5 and 500 then
    raise exception 'Provide a review reason' using errcode = '22023';
  end if;
  select * into application from corporate_private.company_applications
  where id = p_application for update;
  if not found or application.applicant_id = auth.uid() then
    raise exception 'Application unavailable for review' using errcode = '42501';
  end if;
  if (application.state = 'submitted' and p_state = 'under_review')
    or (application.state = 'under_review' and p_state in ('additional_information_required','approved','rejected'))
  then
    if p_state = 'approved' then
      insert into public.shops(name, management_mode) values (application.display_name, 'corporate_mdm')
        returning id into new_company;
      insert into corporate_private.companies values (new_company, 'active');
      insert into corporate_private.memberships(company_id, actor_id, role)
        values (new_company, application.applicant_id, 'company_owner');
      insert into public.members(shop, actor, role)
        values (new_company, application.applicant_id, 'owner')
        on conflict (shop, actor) do update set role = 'owner';
    end if;
    update corporate_private.company_applications set state = p_state, company_id = new_company
      where id = p_application;
    insert into corporate_private.application_events(application_id, actor_id, state, reason)
      values (p_application, auth.uid(), p_state, btrim(p_reason));
    return new_company;
  end if;
  raise exception 'Invalid application transition' using errcode = '22023';
end
$$;
revoke all on function public.corporate_review_company_application(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_review_company_application(uuid,text,text) to authenticated;
