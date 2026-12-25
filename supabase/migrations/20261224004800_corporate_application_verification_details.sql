create table corporate_private.company_application_details (
  application_id uuid primary key references corporate_private.company_applications(id),
  industry text not null check (char_length(btrim(industry)) between 2 and 100),
  business_type text not null check (char_length(btrim(business_type)) between 2 and 80),
  business_email text not null check (char_length(business_email) <= 254 and business_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  business_phone text not null check (business_phone ~ '^[+0-9() .-]{7,32}$'),
  business_address text not null check (char_length(btrim(business_address)) between 8 and 400),
  registration_number text not null default '' check (char_length(registration_number) <= 80),
  representative text not null check (char_length(btrim(representative)) between 2 and 120),
  use_case text not null check (char_length(btrim(use_case)) between 10 and 1000),
  estimated_employees integer not null check (estimated_employees between 1 and 1000000),
  branch_count integer not null check (branch_count between 1 and 10000),
  ownership_declared_at timestamptz not null,
  ownership_declaration_version text not null check (ownership_declaration_version='company-owned-v1')
);
alter table corporate_private.company_application_details enable row level security;
revoke all on corporate_private.company_application_details from public, anon, authenticated;

-- Existing application history remains readable. New submissions require verification details.
revoke execute on function public.corporate_submit_application(text,text,integer,uuid) from authenticated;
create function public.corporate_submit_verified_company(
  p_legal_name text,p_display_name text,p_requested_seats integer,p_application uuid,
  p_details jsonb,p_company_owned boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  application uuid;
begin
  if p_company_owned is distinct from true then
    raise exception 'Company ownership declaration required' using errcode = '22023';
  end if;
  application := public.corporate_submit_application(p_legal_name,p_display_name,p_requested_seats,p_application);
  insert into corporate_private.company_application_details(
    application_id,industry,business_type,business_email,business_phone,business_address,registration_number,
    representative,use_case,estimated_employees,branch_count,ownership_declared_at,ownership_declaration_version
  ) values (
    application,btrim(p_details->>'industry'),btrim(p_details->>'business_type'),lower(btrim(p_details->>'email')),
    btrim(p_details->>'phone'),btrim(p_details->>'address'),coalesce(btrim(p_details->>'registration_number'),''),
    btrim(p_details->>'representative'),btrim(p_details->>'use_case'),(p_details->>'employees')::integer,
    (p_details->>'branches')::integer,now(),'company-owned-v1'
  )
  on conflict (application_id) do update set
    industry=excluded.industry,business_type=excluded.business_type,business_email=excluded.business_email,
    business_phone=excluded.business_phone,business_address=excluded.business_address,
    registration_number=excluded.registration_number,representative=excluded.representative,
    use_case=excluded.use_case,estimated_employees=excluded.estimated_employees,branch_count=excluded.branch_count,
    ownership_declared_at=excluded.ownership_declared_at;
  return application;
end
$$;
revoke all on function public.corporate_submit_verified_company(text,text,integer,uuid,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.corporate_submit_verified_company(text,text,integer,uuid,jsonb,boolean) to authenticated;

create function public.corporate_application_verification(p_application uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  result jsonb;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select from corporate_private.company_applications a where a.id=p_application
    and (a.applicant_id=auth.uid() or corporate_private.is_platform_reviewer())
  ) then raise exception 'Application verification details unavailable' using errcode = '42501'; end if;
  select to_jsonb(d) into result from corporate_private.company_application_details d where d.application_id=p_application;
  return result;
end
$$;
revoke all on function public.corporate_application_verification(uuid) from public, anon, authenticated;
grant execute on function public.corporate_application_verification(uuid) to authenticated;

alter function public.corporate_review_company_application(uuid,text,text) set schema corporate_private;
revoke execute on function corporate_private.corporate_review_company_application(uuid,text,text) from authenticated;

create function public.corporate_review_company_application(p_application uuid,p_state text,p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not corporate_private.is_platform_reviewer() then
    raise exception 'Platform reviewer required' using errcode = '42501';
  end if;
  if p_state = 'approved' and not exists (
    select from corporate_private.company_application_details where application_id=p_application
  ) then raise exception 'Application verification details are required to approve' using errcode = '22023'; end if;
  return corporate_private.corporate_review_company_application(p_application,p_state,p_reason);
end
$$;
revoke all on function public.corporate_review_company_application(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_review_company_application(uuid,text,text) to authenticated;
