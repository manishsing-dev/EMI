-- Run only on isolated staging after the migration chain. Fixtures roll back.
begin;

insert into auth.users (id, email) values
  ('20000000-0000-4000-8000-000000000001', 'phase1-owner-a@example.invalid'),
  ('20000000-0000-4000-8000-000000000002', 'phase1-owner-b@example.invalid');

insert into public.shops (id, name, management_mode) values
  ('10000000-0000-4000-8000-000000000001', 'Phase 1 Company A', 'corporate_mdm'),
  ('10000000-0000-4000-8000-000000000002', 'Phase 1 Company B', 'corporate_mdm'),
  ('10000000-0000-4000-8000-000000000003', 'Phase 1 Company C', 'corporate_mdm');

insert into corporate_private.companies values
  ('10000000-0000-4000-8000-000000000001', 'active'),
  ('10000000-0000-4000-8000-000000000002', 'active'),
  ('10000000-0000-4000-8000-000000000003', 'pending');

insert into corporate_private.memberships (company_id, actor_id, role) values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'company_owner'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'company_owner'),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 'company_owner');

insert into public.corporate_branches (company_id, id, name)
select company_id, company_id, 'Main' from corporate_private.companies
where company_id::text like '10000000-0000-4000-8000-00000000000%';
insert into public.corporate_departments (company_id, id, branch_id, name)
select company_id, id, id, 'Operations' from public.corporate_branches where id = company_id;
insert into public.corporate_teams (company_id, id, department_id, name)
select company_id, id, id, 'Field' from public.corporate_departments where id = company_id;

insert into storage.objects (bucket_id, name)
select 'corporate-private-media', company_id || '/staging-probe.txt'
from corporate_private.companies
where company_id::text like '10000000-0000-4000-8000-00000000000%';

do $$
begin
  insert into public.corporate_departments (company_id, branch_id, name)
  values ('10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000002', 'Invalid');
  raise exception 'Cross-company branch reference was accepted';
exception when foreign_key_violation then
  null;
end $$;

set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
do $$
declare
  company constant uuid := '10000000-0000-4000-8000-000000000001';
begin
  if (select array_agg(company_id) from public.corporate_branches) is distinct from array[company]
    or (select array_agg(company_id) from public.corporate_departments) is distinct from array[company]
    or (select array_agg(company_id) from public.corporate_teams) is distinct from array[company]
    or (select array_agg(company_id) from public.corporate_list_workspaces()) is distinct from array[company]
    or (select array_agg(name) from storage.objects where bucket_id = 'corporate-private-media')
      is distinct from array[company || '/staging-probe.txt']
  then raise exception 'Company A read scope failed'; end if;
  begin
    delete from public.corporate_teams where company_id <> company;
    raise exception 'Authenticated role has unexpected team deletion permission';
  exception when insufficient_privilege then null;
  end;
  begin
    update corporate_private.memberships set role = 'company_owner';
    raise exception 'Authenticated role has unexpected membership update permission';
  exception when insufficient_privilege then null;
  end;
end $$;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
do $$
declare
  company constant uuid := '10000000-0000-4000-8000-000000000002';
begin
  if (select array_agg(company_id) from public.corporate_teams) is distinct from array[company]
    or (select array_agg(company_id) from public.corporate_list_workspaces()) is distinct from array[company]
    or (select array_agg(name) from storage.objects where bucket_id = 'corporate-private-media')
      is distinct from array[company || '/staging-probe.txt']
  then raise exception 'Company B read scope failed'; end if;
end $$;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
do $$
begin
  if exists (select from public.corporate_list_workspaces())
    or exists (select from public.corporate_teams)
    or exists (select from storage.objects where bucket_id = 'corporate-private-media')
  then raise exception 'AAL1 session obtained tenant data'; end if;
end $$;

reset role;
update corporate_private.companies set state = 'suspended'
where company_id = '10000000-0000-4000-8000-000000000002';
update corporate_private.memberships set revoked_at = now()
where actor_id = '20000000-0000-4000-8000-000000000001';
set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
do $$
begin
  if exists (select from public.corporate_list_workspaces())
  then raise exception 'Suspended tenant visible'; end if;
end $$;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
do $$
begin
  if exists (select from public.corporate_list_workspaces())
  then raise exception 'Revoked membership still grants access'; end if;
end $$;

reset role;
set local role anon;
do $$
begin
  perform public.corporate_list_workspaces();
  raise exception 'Anonymous workspace RPC call succeeded';
exception when insufficient_privilege then null;
end $$;
reset role;
rollback;
select 'Phase 1 staging SQL isolation checks passed; fixtures rolled back' as result;
