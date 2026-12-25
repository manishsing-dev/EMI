-- Application review grants no access to existing tenant records.
create table corporate_private.company_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null references auth.users(id),
  legal_name text not null check (char_length(btrim(legal_name)) between 2 and 200),
  display_name text not null check (char_length(btrim(display_name)) between 2 and 120),
  requested_seats integer not null check (requested_seats between 1 and 100000),
  state text not null default 'submitted' check (state in ('submitted','under_review','additional_information_required','approved','rejected')),
  submitted_at timestamptz not null default now(),
  company_id uuid unique references corporate_private.companies(company_id)
);
create index corporate_applications_applicant_idx on corporate_private.company_applications(applicant_id);
create index corporate_applications_review_order_idx on corporate_private.company_applications(submitted_at desc, id desc);
create unique index corporate_applications_one_open on corporate_private.company_applications(applicant_id)
  where state in ('submitted','under_review','additional_information_required');

create table corporate_private.application_events (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references corporate_private.company_applications(id),
  actor_id uuid not null references auth.users(id),
  state text not null,
  reason text not null,
  recorded_at timestamptz not null default now()
);
create index corporate_application_events_application_idx on corporate_private.application_events(application_id, recorded_at);
create index corporate_application_events_actor_idx on corporate_private.application_events(actor_id);
alter table corporate_private.company_applications enable row level security;
alter table corporate_private.application_events enable row level security;
revoke all on corporate_private.company_applications, corporate_private.application_events from public, anon, authenticated;

create function corporate_private.is_platform_reviewer()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(auth.jwt()->>'aal' = 'aal2', false) and exists (
    select 1 from emilock_private.platform_admins where actor = (select auth.uid())
  )
$$;
revoke all on function corporate_private.is_platform_reviewer() from public, anon, authenticated;

create function public.corporate_review_company_application(p_application uuid, p_state text, p_reason text)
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

create function public.corporate_submit_application(p_legal_name text, p_display_name text, p_requested_seats integer, p_application uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  application_id uuid;
  applicant uuid := auth.uid();
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from auth.users where id = applicant and email_confirmed_at is not null
  ) then raise exception 'Verified applicant with MFA required' using errcode = '42501'; end if;
  if p_application is null then
    insert into corporate_private.company_applications(applicant_id, legal_name, display_name, requested_seats)
    values (applicant, btrim(p_legal_name), btrim(p_display_name), p_requested_seats)
    returning id into application_id;
  else
    update corporate_private.company_applications
    set legal_name = btrim(p_legal_name), display_name = btrim(p_display_name),
      requested_seats = p_requested_seats, state = 'submitted'
    where id = p_application and applicant_id = applicant and state = 'additional_information_required'
    returning id into application_id;
    if not found then raise exception 'Application unavailable for resubmission' using errcode = '42501'; end if;
  end if;
  insert into corporate_private.application_events(application_id, actor_id, state, reason)
  values (application_id, applicant, 'submitted', 'Application submitted');
  return application_id;
end
$$;
revoke all on function public.corporate_submit_application(text,text,integer,uuid) from public, anon, authenticated;
grant execute on function public.corporate_submit_application(text,text,integer,uuid) to authenticated;

create function public.corporate_list_applications(
  p_review_queue boolean default false,
  p_before timestamptz default null,
  p_before_id uuid default null
)
returns table(id uuid, legal_name text, display_name text, requested_seats integer,
  state text, submitted_at timestamptz, company_id uuid)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2'
    or (p_review_queue and not corporate_private.is_platform_reviewer())
  then raise exception 'Application listing unavailable' using errcode = '42501'; end if;
  if (p_before is null) <> (p_before_id is null) then
    raise exception 'Both pagination cursor fields are required' using errcode = '22023';
  end if;
  return query
    select a.id, a.legal_name, a.display_name, a.requested_seats, a.state, a.submitted_at, a.company_id
    from corporate_private.company_applications a
    where (p_review_queue or a.applicant_id = auth.uid())
      and (p_before is null or (a.submitted_at, a.id) < (p_before, p_before_id))
    order by a.submitted_at desc, a.id desc limit 50;
end
$$;
revoke all on function public.corporate_list_applications(boolean,timestamptz,uuid) from public, anon, authenticated;
grant execute on function public.corporate_list_applications(boolean,timestamptz,uuid) to authenticated;
