-- Test documents for the staging onboarding workflow. No commercial terms are published here.
create table corporate_private.registration_documents(
  kind text not null, version integer not null check(version>0), title text not null, body text not null,
  primary key(kind,version)
);
insert into corporate_private.registration_documents(kind,version,title,body) values
('terms',1,'Platform terms of service','This staging workspace is for authorized testing with fictional records only. Do not enter live business or personal data.'),
('privacy',1,'Privacy policy','The test service stores registration details, membership, asset records and audit events. Authorized reviewers can read submitted application details.'),
('management',1,'Corporate device management agreement','Only enroll authorized company assets through an approved management provider. Confirm management scope with each employee.'),
('use',1,'Acceptable use policy','Do not use this workspace for covert monitoring, financing enforcement, personal devices or bypassing device safeguards.'),
('ownership',1,'Company ownership declaration','I confirm that the devices to be managed are company-owned.'),
('administrator',1,'Administrator responsibilities','Protect administrator access with MFA, assign minimum permissions and revoke access promptly when responsibilities change.'),
('disclosure',1,'Employee disclosure requirements','Provide employees with a current management notice before enrollment and record acknowledgements for each assignment.');
create table corporate_private.registration_acceptances(
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references corporate_private.company_applications(id) on delete cascade,
  actor_id uuid not null references auth.users(id),accepted_at timestamptz not null default clock_timestamp(),
  documents jsonb not null
);
create index registration_acceptance_history on corporate_private.registration_acceptances(application_id,accepted_at desc);
alter table corporate_private.registration_documents enable row level security;
alter table corporate_private.registration_acceptances enable row level security;
revoke all on corporate_private.registration_documents,corporate_private.registration_acceptances from public,anon,authenticated;

create function public.corporate_registration_documents()
returns table(kind text,version integer,title text,body text)
language sql stable security definer set search_path='' as $$
  select distinct on (d.kind) d.kind,d.version,d.title,d.body from corporate_private.registration_documents d
    order by d.kind,d.version desc
$$;
revoke all on function public.corporate_registration_documents() from public,anon,authenticated;
grant execute on function public.corporate_registration_documents() to authenticated;

alter function public.corporate_submit_verified_company(text,text,integer,uuid,jsonb,boolean) set schema corporate_private;
revoke all on function corporate_private.corporate_submit_verified_company(text,text,integer,uuid,jsonb,boolean) from public,anon,authenticated;
create function public.corporate_submit_verified_company(
  p_legal_name text,p_display_name text,p_requested_seats integer,p_application uuid,p_details jsonb,p_company_owned boolean
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  submitted uuid; docs jsonb; versions jsonb;
begin
  select jsonb_agg(to_jsonb(d) order by kind),jsonb_object_agg(kind,version) into docs,versions from public.corporate_registration_documents() d;
  if versions is null or (p_details->'accepted_versions') is distinct from versions or p_company_owned is distinct from true then
    raise exception 'Review and accept all current documents' using errcode='22023';
  end if;
  submitted:=corporate_private.corporate_submit_verified_company(p_legal_name,p_display_name,p_requested_seats,p_application,p_details,p_company_owned);
  insert into corporate_private.registration_acceptances(application_id,actor_id,documents) values(submitted,auth.uid(),docs);
  return submitted;
end $$;
revoke all on function public.corporate_submit_verified_company(text,text,integer,uuid,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.corporate_submit_verified_company(text,text,integer,uuid,jsonb,boolean) to authenticated;
create function public.corporate_agreement_receipt(p_application uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(select from corporate_private.company_applications a
    where a.id=p_application and (a.applicant_id=auth.uid() or corporate_private.is_platform_reviewer())) then
    raise exception 'Receipt access denied' using errcode='42501'; end if;
  return (select jsonb_build_object('accepted_at',accepted_at,'documents',documents)
    from corporate_private.registration_acceptances where application_id=p_application order by accepted_at desc limit 1);
end $$;
revoke all on function public.corporate_agreement_receipt(uuid) from public,anon,authenticated;
grant execute on function public.corporate_agreement_receipt(uuid) to authenticated;
