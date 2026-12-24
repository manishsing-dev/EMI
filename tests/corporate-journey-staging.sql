begin;
insert into auth.users(id,email,email_confirmed_at) values
  ('20000000-0000-4000-8000-000000000011','staging-applicant@example.invalid',now()),
  ('20000000-0000-4000-8000-000000000012','staging-reviewer@example.invalid',now()),
  ('20000000-0000-4000-8000-000000000013','staging-viewer@example.invalid',now());
insert into emilock_private.platform_admins(actor) values ('20000000-0000-4000-8000-000000000012');

set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}';
select set_config('fixture.application', public.corporate_submit_verified_company(
  'Staging Company Limited','Staging Company',1,null,
  '{"industry":"Field services","business_type":"Limited company","email":"company@example.invalid","phone":"+1 202 555 0130","address":"123 Fictional Avenue","representative":"Staging Representative","use_case":"Manage company phones for field services.","employees":5,"branches":1,"accepted_versions":{"terms":1,"privacy":1,"management":1,"use":1,"ownership":1,"administrator":1,"disclosure":1}}'::jsonb,
  true
)::text, true);
do $$
begin
  if jsonb_array_length(public.corporate_agreement_receipt(current_setting('fixture.application')::uuid)->'documents') is distinct from 7 then
    raise exception 'Missing agreement receipt'; end if;
  begin
    perform public.corporate_submit_verified_company('Stale','Stale',1,null,'{"accepted_versions":{"terms":0}}',true);
    raise exception 'Outdated documents accepted';
  exception when invalid_parameter_value then null; end;
  if exists (select from public.corporate_list_workspaces()) then
    raise exception 'Pending applicant received workspace';
  end if;
end $$;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}';
select public.corporate_review_company_application(current_setting('fixture.application')::uuid,'under_review','Staging review');
select set_config('fixture.company', public.corporate_review_company_application(
  current_setting('fixture.application')::uuid,'approved','Staging approval'
)::text, true);
select public.corporate_allocate_licenses(current_setting('fixture.company')::uuid,1,now()+interval '1 day','Staging allocation');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}';
do $$
declare
  company constant uuid := current_setting('fixture.company')::uuid;
  branch uuid;
  dept uuid;
  sibling uuid;
  employee uuid;
  asset uuid;
  second_asset uuid;
  reservation uuid;
begin
  if (select array_agg(company_id) from public.corporate_list_workspaces()) is distinct from array[company] then
    raise exception 'Approved company workspace unavailable';
  end if;
  perform public.corporate_save_support(company,'+1 202 555 0130','Contact company IT.');
  begin
    perform public.corporate_save_onboarding(company,'review',true);
    raise exception 'Incomplete company setup was accepted';
  exception when invalid_parameter_value then null;
  end;
  if (select support_phone from public.corporate_company_support(company)) is distinct from '+1 202 555 0130' then
    raise exception 'Support settings failed to persist';
  end if;
  branch := public.corporate_create_unit(company,'branch','Headquarters');
  dept:=public.corporate_create_unit(company,'department','Operations',branch);
  sibling:=public.corporate_create_unit(company,'department','Sales',branch);
  perform set_config('fixture.dept',dept::text,true);
  perform set_config('fixture.branch',branch::text,true);
  perform public.corporate_import_employees(company,'[{"code":"B1","name":"Sam Green"},{"code":"B2","name":"Lee Blue"}]');
  begin
    perform public.corporate_import_employees(company,'[{"code":"B3","name":"Kim Green"},{"code":"B2","name":"Lee Blue"}]');
    raise exception 'Duplicate import accepted';
  exception when unique_violation then null;
  end;
  if (select count(*) from public.corporate_search_employees(company,'B',null,'active')) <> 2 then
    raise exception 'Import was not atomic';
  end if;
  employee := public.corporate_save_profile(company,null,'Fictional Employee','E-001',dept,'Coordinator','test@example.invalid','12345');
  perform public.corporate_save_profile(company,null,'North Staff','N-001',sibling,'Lead',null,null);
  if not exists(select from public.corporate_people(company,'E-001') where work_email='test@example.invalid' and phone='12345')
    then raise exception 'Contact profile missing'; end if;
  begin
    perform public.corporate_offboard_batch(company,array[employee,gen_random_uuid()]);
    raise exception 'Unknown employee accepted';
  exception when insufficient_privilege then null; end;
  if public.corporate_offboard_batch(company,array(select id from public.corporate_people(company,'B')))<>2 then raise exception 'Wrong batch size'; end if;
  if (select count(*) from public.corporate_people(company,'B','offboarded'))<>2 then
    raise exception 'Batch offboarding failed';
  end if;
  if (select count(*) from public.corporate_search_employees(company,'fictional',null,'active')) <> 1
    or exists (select from public.corporate_search_employees(company,'fictional',null,'offboarded')) then
    raise exception 'Employee directory returned incorrect search results';
  end if;
  asset := public.corporate_create_asset(company,'A-001','Staging phone',branch);
  second_asset := public.corporate_create_asset(company,'A-002','Staging phone 2',branch);
  if public.corporate_change_asset_assignment(company,asset,employee) is null then
    raise exception 'Assignment not recorded';
  end if;
  reservation := public.corporate_reserve_asset_enrollment(company,asset);
  if public.corporate_inventory_page(company,'Staging phone','assigned')->'assets'->0->>'employee_code' is distinct from 'E-001'
    or public.corporate_inventory_page(company,'A-001','reserved')->'usage'->>'reserved' is distinct from '1'
    or public.corporate_workspace_context(company)->>'report_read' is distinct from 'true'
    or not exists(select from public.corporate_saas_asset_history(company,asset) where employee_code='E-001') then
    raise exception 'Inventory context mismatch';
  end if;
  perform public.corporate_schedule_reports(company,'daily');
  perform public.corporate_schedule_reports(company,'daily');
  if jsonb_array_length(public.corporate_report_archive(company)->'reports')<>1
    or public.corporate_report_archive(company)->'reports'->0->'metrics'->>'reserved' is distinct from '1'
    or not exists(select from public.corporate_workspace_notices(company) where kind='reservations') then
    raise exception 'Report schedule or notification failed';
  end if;
  perform public.corporate_schedule_reports(company,'off');
  if public.corporate_report_archive(company)->'schedule'->>'next_run' is not null then raise exception 'Report schedule not cancelled'; end if;
  if reservation is null or reservation is distinct from public.corporate_reserve_asset_enrollment(company,asset) then
    raise exception 'Reservation was not idempotent';
  end if;
  begin
    perform public.corporate_reserve_asset_enrollment(company,second_asset);
    raise exception 'Capacity check allowed a second reservation';
  exception when invalid_parameter_value then null;
  end;
  perform set_config('fixture.asset',asset::text,true);
  perform set_config('fixture.reservation',reservation::text,true);
  perform set_config('fixture.employee',employee::text,true);
  perform public.corporate_publish_disclosure(company,'Device management notice','This staging device is company owned.');
  perform public.corporate_save_onboarding(company,'assets');
  if public.corporate_onboarding(company)->>'step' <> 'assets' then
    raise exception 'Onboarding resume step was not saved';
  end if;
  if public.corporate_save_onboarding(company,'review',true)->>'completed_at' is null then
    raise exception 'Completed onboarding was not recorded';
  end if;
  if not exists (select from public.corporate_operations_report(company) where asset_tag='A-001' and assigned) then
    raise exception 'Authorized inventory report did not reflect assignment';
  end if;
  if not exists (select from public.corporate_workspace_notices(company) where kind='licenses_expiring') then
    raise exception 'Upcoming license expiration notice missing';
  end if;
  perform set_config('fixture.invitation',public.corporate_invite_member(company,'staging-viewer@example.invalid','viewer')::text,true);
  if public.corporate_publish_device_policy(company,true,false) <> 1 then
    raise exception 'Desired policy version was not recorded';
  end if;
  perform public.corporate_request_managed_app_intent(company,'com.safetyguard.staging','install');
  if not (public.corporate_management_requests(company)->'apps' @> '[{"package_name":"com.safetyguard.staging","requested_action":"install"}]'::jsonb) then
    raise exception 'Managed app request unavailable';
  end if;
  perform set_config('fixture.case',public.corporate_open_support_case(company,'Staging support request','A fictional company setup question.')::text,true);
  if not exists (select from public.corporate_recent_activity(company) where action = 'assignment.insert') then
    raise exception 'Assignment audit event missing';
  end if;
end $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}';
do $$
begin
  perform public.corporate_accept_invitation(current_setting('fixture.invitation')::uuid);
  raise exception 'Invitation was accepted by the wrong verified email';
exception when insufficient_privilege then null;
end $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal2"}';
do $$
declare
  company uuid := public.corporate_accept_invitation(current_setting('fixture.invitation')::uuid);
begin
  if not exists (select from public.corporate_list_workspaces() where company_id=company) then
    raise exception 'Invited member did not receive their company';
  end if;
  begin
    perform public.corporate_import_employees(company,'[{"code":"BAD","name":"Denied Import"}]');
    raise exception 'Viewer imported employees';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.corporate_allocate_term(company,1,'monthly','Unauthorized allocation');
    raise exception 'Viewer allocated seats';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.corporate_support_messages(company,current_setting('fixture.case')::uuid);
    raise exception 'Viewer accessed a support case';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.corporate_invite_member(company,'fallback@example.invalid','company_admin');
    raise exception 'Viewer escalated their privileges';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.corporate_publish_device_policy(company,false,true);
    raise exception 'Viewer published policy';
  exception when insufficient_privilege then null;
  end;
end $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}';
select public.corporate_set_directory_scope(current_setting('fixture.company')::uuid,'20000000-0000-4000-8000-000000000013',null,current_setting('fixture.dept')::uuid);
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal2"}';
do $$
declare c uuid:=current_setting('fixture.company')::uuid;
begin
  if (select count(*) from public.corporate_people(c))<>1 or exists(select from public.corporate_people(c) where work_email is not null or phone is not null)
    or exists(select from public.corporate_employees where shop=c) then raise exception 'Directory scope leak'; end if;
  begin
    perform public.corporate_set_directory_scope(c,auth.uid(),current_setting('fixture.branch')::uuid,null);
    raise exception 'Viewer escalated scope';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}';
select public.corporate_set_directory_scope(current_setting('fixture.company')::uuid,'20000000-0000-4000-8000-000000000013',current_setting('fixture.branch')::uuid,null);
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal2"}';
do $$
declare c uuid:=current_setting('fixture.company')::uuid;
begin
  if (select count(*) from public.corporate_people(c))<>2 or exists(select from public.corporate_people(c) where work_email is not null or phone is not null)
    or exists(select from public.corporate_employees where shop=c) then raise exception 'Directory scope leak'; end if;
  begin
    perform public.corporate_set_directory_scope(c,auth.uid(),current_setting('fixture.branch')::uuid,null);
    raise exception 'Viewer escalated scope';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}';
select public.corporate_set_directory_scope(current_setting('fixture.company')::uuid,'20000000-0000-4000-8000-000000000013',null,null);
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal2"}';
do $$
declare c uuid:=current_setting('fixture.company')::uuid;
begin
  if (select count(*) from public.corporate_people(c))<>0 or exists(select from public.corporate_people(c) where work_email is not null or phone is not null)
    or exists(select from public.corporate_employees where shop=c) then raise exception 'Directory scope leak'; end if;
  begin
    perform public.corporate_set_directory_scope(c,auth.uid(),current_setting('fixture.branch')::uuid,null);
    raise exception 'Viewer escalated scope';
  exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}';
select public.corporate_change_company_member(current_setting('fixture.company')::uuid,
  '20000000-0000-4000-8000-000000000013','viewer',true);
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal2"}';
do $$
begin
  if exists (select from public.corporate_list_workspaces()) then
    raise exception 'Revoked member retained their company workspace';
  end if;
end $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}';
reset role;
do $$
declare
  bound record;
  previous_issue timestamptz;
  replacement text;
  notice record;
  acknowledged timestamptz;
begin
  select * into bound from corporate_private.bind_verified_device(
    current_setting('fixture.company')::uuid, current_setting('fixture.asset')::uuid,
    current_setting('fixture.reservation')::uuid, 'fictional-provider-reference'
  );
  select issued_at into previous_issue from corporate_private.device_identities where id=bound.identity_id;
  replacement := corporate_private.rotate_verified_device(current_setting('fixture.company')::uuid,
    current_setting('fixture.asset')::uuid,bound.identity_id,'fictional-provider-reference',previous_issue);
  begin
    perform public.corporate_device_snapshot(bound.identity_id,bound.credential);
    raise exception 'Old credential accepted';
  exception when insufficient_privilege then null;
  end;
  begin
    perform corporate_private.rotate_verified_device(current_setting('fixture.company')::uuid,
      current_setting('fixture.asset')::uuid,bound.identity_id,'fictional-provider-reference',previous_issue);
    raise exception 'Stale rotation accepted';
  exception when insufficient_privilege then null;
  end;
  bound.credential := replacement;
  if public.corporate_device_profile(bound.identity_id,bound.credential)->>'asset_tag' <> 'A-001' then
    raise exception 'Device credential did not resolve to bound asset';
  end if;
  if not exists (select from public.corporate_device_desired_policy(bound.identity_id,bound.credential)
    where version=1 and screen_capture_disabled and not camera_disabled) then
    raise exception 'Device could not read its desired policy';
  end if;
  perform corporate_private.record_verified_policy_receipt(current_setting('fixture.company')::uuid,
    bound.identity_id,'fictional-provider-reference',1,'applied',clock_timestamp());
  begin
    perform corporate_private.observe_managed_app(current_setting('fixture.company')::uuid,bound.identity_id,
      'wrong-provider','com.safetyguard.staging',true,clock_timestamp());
    raise exception 'Wrong provider accepted';
  exception when insufficient_privilege then null; end;
  perform corporate_private.observe_managed_app(current_setting('fixture.company')::uuid,bound.identity_id,
    'fictional-provider-reference','com.safetyguard.staging',true,clock_timestamp());
  if public.corporate_management_requests(current_setting('fixture.company')::uuid)->'apps'->0->>'confirmed' is distinct from '1'
    or public.corporate_device_snapshot(bound.identity_id,bound.credential)->'evidence'->>'outcome' is distinct from 'applied'
    then raise exception 'Provider evidence mismatch'; end if;
  if not exists (select from public.corporate_asset_policy_status(current_setting('fixture.company')::uuid,
    current_setting('fixture.asset')::uuid) where desired_version=1 and outcome='applied') then
    raise exception 'Verified policy receipt unavailable';
  end if;
  if (select support_phone from public.corporate_device_support(bound.identity_id,bound.credential))
      is distinct from '+1 202 555 0130' then
    raise exception 'Device could not read its company support details';
  end if;
  if public.corporate_device_snapshot(bound.identity_id,bound.credential)->'profile'->>'asset_tag' <> 'A-001' then
    raise exception 'Device snapshot did not resolve to bound asset';
  end if;
  if public.corporate_device_snapshot(bound.identity_id,bound.credential)->'assignment'->>'employee_code'
      is distinct from 'E-001' then
    raise exception 'Current employee assignment missing from device snapshot';
  end if;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'request');
  begin
    perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'read');
    raise exception 'Unexpected diagnostic access';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'grant');
    raise exception 'Unexpected diagnostic access';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000013","role":"authenticated","aal":"aal2"}',true);
  begin
    perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'grant');
    raise exception 'Unexpected diagnostic access';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'grant');
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}',true);
  if (public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'read')->>'assigned')::int is distinct from 1 then raise exception 'Incorrect assignment totals'; end if;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'revoke');
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}',true);
  begin
    perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'read');
    raise exception 'Unexpected diagnostic access';
  exception when insufficient_privilege then null;
  end;
  perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'request');
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'grant');
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}',true);
  update corporate_private.support_cases set diagnostic_until=clock_timestamp()-interval '1 second'
    where company_id=current_setting('fixture.company')::uuid and id=current_setting('fixture.case')::uuid;
  begin
    perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'read');
    raise exception 'Expired diagnostic grant still usable';
  exception when insufficient_privilege then null;
  end;
  perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'request');
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'grant');
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_reply_support_case(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,
    'Fictional staging response.',true,true);
  begin
    perform public.corporate_case_diagnostics(current_setting('fixture.company')::uuid,current_setting('fixture.case')::uuid,'read');
    raise exception 'Unexpected diagnostic access';
  exception when insufficient_privilege then null;
  end;

  perform public.corporate_set_company_admin_state(current_setting('fixture.company')::uuid,'suspended','Stage suspension safety check');
  if (public.corporate_platform_overview()->>'suspended_companies')::int < 1 then
    raise exception 'Suspended company was not represented in the platform overview';
  end if;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}',true);
  if exists (select from public.corporate_list_workspaces())
     or public.corporate_device_snapshot(bound.identity_id,bound.credential)->'profile'->>'asset_tag' <> 'A-001' then
    raise exception 'Company suspension did not isolate admins from enrolled devices';
  end if;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_set_company_admin_state(current_setting('fixture.company')::uuid,'active','Restore fictional company admin access');
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}',true);
  if not exists (select from public.corporate_support_messages(current_setting('fixture.company')::uuid,
    current_setting('fixture.case')::uuid) where author_scope='platform') then
    raise exception 'Company could not read authorized platform support reply';
  end if;
  if exists (select from corporate_private.enrollment_reservations
    where id = current_setting('fixture.reservation')::uuid) then
    raise exception 'Reservation was not consumed';
  end if;
  select * into notice from public.corporate_device_disclosure(bound.identity_id,bound.credential);
  if notice.disclosure_id is null or notice.acknowledged then
    raise exception 'Current disclosure was unavailable';
  end if;
  acknowledged := public.corporate_acknowledge_disclosure(
    bound.identity_id,bound.credential,notice.assignment_id,notice.disclosure_id
  );
  if acknowledged is null or acknowledged is distinct from public.corporate_acknowledge_disclosure(
    bound.identity_id,bound.credential,notice.assignment_id,notice.disclosure_id
  ) then raise exception 'Disclosure acknowledgement was not idempotent'; end if;
  if not exists(select from public.corporate_compliance_page(current_setting('fixture.company')::uuid)
    where asset_tag='A-001' and provider_status='applied' and acknowledgement='acknowledged')
    or exists(select from public.corporate_compliance_page(current_setting('fixture.company')::uuid,null,true) where asset_tag='A-001') then
    raise exception 'Compliance report mismatch';
  end if;
  perform public.corporate_offboard_employee(current_setting('fixture.company')::uuid,current_setting('fixture.employee')::uuid);
  if (select count(*) from public.corporate_search_employees(current_setting('fixture.company')::uuid,'e-001',null,'offboarded')) <> 1 then
    raise exception 'Offboarded employee search did not reflect status';
  end if;
  if public.corporate_device_snapshot(bound.identity_id,bound.credential)->'assignment' is distinct from 'null'::jsonb then
    raise exception 'Offboarded employee remained in device snapshot';
  end if;
  if exists (select from public.corporate_device_disclosure(bound.identity_id,bound.credential)) then
    raise exception 'Offboarded employee disclosure remained active';
  end if;
  begin
    perform public.corporate_acknowledge_disclosure(bound.identity_id,bound.credential,notice.assignment_id,notice.disclosure_id);
    raise exception 'Stale assignment acknowledged';
  exception when insufficient_privilege then null;
  end;
  if not corporate_private.record_verified_device_release(current_setting('fixture.company')::uuid,
    bound.identity_id,'fictional-provider-reference','synthetic-release-receipt') then
    raise exception 'Provider release receipt did not revoke the bound identity';
  end if;
  begin
    perform public.corporate_device_snapshot(bound.identity_id,bound.credential);
    raise exception 'Released device still resolves a snapshot';
  exception when insufficient_privilege then null;
  end;
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}';
do $$
declare c uuid:=current_setting('fixture.company')::uuid; allocation record;
begin
  select * into strict allocation from public.corporate_allocation_page(c);
  perform public.corporate_update_allocation(c,allocation.id,1,4,12,'Annual extension');
  begin
    perform public.corporate_update_allocation(c,allocation.id,1,3,0,'Stale revision');
    raise exception 'Stale renewal accepted';
  exception when serialization_failure then null; end;
  perform public.corporate_update_allocation(c,allocation.id,2,2,0,'Seat reduction');
  if not exists(select from public.corporate_allocation_page(c) where revision=3 and seats=2 and expires_at>allocation.expires_at)
    then raise exception 'Renewal not reflected'; end if;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000011","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_request_seats(c,3,'Additional test seats');
  begin
    perform public.corporate_request_seats(c,3,'Duplicate seat request');
    raise exception 'Two pending requests accepted';
  exception when unique_violation then null; end;
  begin
    perform public.corporate_review_seats(c,(select id from public.corporate_seat_requests(c)),'monthly','Unauthorized approval');
    raise exception 'Company approved its own request';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims','{"sub":"20000000-0000-4000-8000-000000000012","role":"authenticated","aal":"aal2"}',true);
  perform public.corporate_review_seats(c,(select id from public.corporate_seat_requests()),'monthly','Approved test seats');
  if (select sum(seats) from public.corporate_allocation_page(c))<>5 then
    raise exception 'Approved allocation missing'; end if;
end $$;
rollback;
select 'Staging journey passed: approval, allocation, onboarding, invitation and revocation, assets, reports, policy requests, device profiles and acknowledgement' as result;

