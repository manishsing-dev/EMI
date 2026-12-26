-- Company-owned Safety Guard assets only. No existing asset is opted in.
-- Two independently authenticated company owners must approve a per-assignment
-- recovery configuration. Employee notice and live enrolled-device credentials
-- are required; no credentials, Google passwords or account IDs in audit output.
create table corporate_private.enterprise_recovery_policies (
  shop uuid not null,
  loan uuid not null,
  assignment_id uuid not null references public.corporate_device_assignments(id),
  consent_version integer not null,
  account_ids text[] not null default '{}',
  state text not null default 'pending' check (state in ('pending','approved','disabled')),
  prepared_by uuid not null,
  approved_by uuid,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  primary key(shop,loan),
  foreign key(shop,loan) references public.agreements(shop,id) on delete cascade,
  check(state <> 'approved' or (approved_by is not null and approved_by <> prepared_by)),
  check(state = 'disabled' or cardinality(account_ids) = 2)
);
alter table corporate_private.enterprise_recovery_policies enable row level security;
revoke all on corporate_private.enterprise_recovery_policies from public, anon, authenticated;

create function corporate_private.assert_recovery_owner(p_shop uuid,p_loan uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members m join public.shops s on s.id=m.shop
    join public.agreements a on a.shop=m.shop and a.id=p_loan
    where m.shop=p_shop and m.actor=auth.uid() and m.role='owner'
      and s.management_mode='corporate_mdm'
  ) then raise exception 'Company owner with MFA required' using errcode='42501'; end if;
end $$;
revoke all on function corporate_private.assert_recovery_owner(uuid,uuid) from public,anon,authenticated;

create function corporate_private.current_recovery_assignment(p_shop uuid,p_loan uuid)
returns table(assignment_id uuid,consent_version integer)
language sql stable security definer set search_path='' as $$
  select d.id,v.version
  from public.corporate_device_assignments d
  join public.corporate_employees e on e.shop=d.shop and e.id=d.employee_id and e.active
  join public.shops s on s.id=d.shop and s.management_mode='corporate_mdm'
  join lateral (select c.version from public.corporate_consent_versions c where c.shop=d.shop order by c.version desc limit 1) v on true
  where d.shop=p_shop and d.loan=p_loan and d.returned_at is null
    and exists(select 1 from public.corporate_consent_acceptances c
      where c.shop=d.shop and c.loan=d.loan and c.employee_id=d.employee_id
        and c.version=v.version and c.accepted_at >= d.assigned_at)
    and not exists(select 1 from emilock_private.release_receipts r where r.loan=d.loan)
    and not exists(select 1 from public.device_commands r where r.shop=d.shop and r.loan=d.loan and r.command_type='RELEASE_DEVICE')
  order by d.assigned_at desc limit 1
$$;
revoke all on function corporate_private.current_recovery_assignment(uuid,uuid) from public,anon,authenticated;

-- Prepare only; a separate owner must review and approve. No default policy.
create function public.corporate_prepare_enterprise_recovery(p_shop uuid,p_loan uuid,p_account_ids text[],p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a record; out_row corporate_private.enterprise_recovery_policies%rowtype;
begin
  perform corporate_private.assert_recovery_owner(p_shop,p_loan);
  if p_confirmed is distinct from true or coalesce(cardinality(p_account_ids),0)<>2
    or p_account_ids[1] is null or p_account_ids[2] is null
    or p_account_ids[1]=p_account_ids[2]
    or p_account_ids[1] !~ '^[1-9][0-9]{9,29}$' or p_account_ids[2] !~ '^[1-9][0-9]{9,29}$'
  then raise exception 'Two distinct verified company recovery account IDs and ownership confirmation required' using errcode='22023'; end if;
  perform 1 from public.agreements where shop=p_shop and id=p_loan for update;
  select * into a from corporate_private.current_recovery_assignment(p_shop,p_loan);
  if not found then raise exception 'Active corporate assignment with current employee notice required' using errcode='42501'; end if;
  if exists(select 1 from corporate_private.enterprise_recovery_policies p where p.shop=p_shop and p.loan=p_loan and p.state='approved') then
    raise exception 'Disable the existing policy and verify recovery before changing accounts' using errcode='22023';
  end if;
  -- Do not replace a disabled configuration until the device reports removal.
  if exists(select 1 from corporate_private.enterprise_recovery_policies p where p.shop=p_shop and p.loan=p_loan and p.state='disabled' and p.approved_by is not null) and not exists (
    select 1 from public.device_capabilities c join corporate_private.enterprise_recovery_policies p on (p.shop,p.loan)=(c.shop,c.loan)
    where c.shop=p_shop and c.loan=p_loan and c.verified_at>=p.updated_at
      and c.capability_matrix->>'corporate_recovery_result'='CLEARED'
      and c.capability_matrix->>'frp_policy_active'='false'
  ) then raise exception 'Wait for verified enterprise policy removal before changing configuration' using errcode='22023'; end if;
  insert into corporate_private.enterprise_recovery_policies(shop,loan,assignment_id,consent_version,account_ids,prepared_by)
    values(p_shop,p_loan,a.assignment_id,a.consent_version,p_account_ids,auth.uid())
  on conflict(shop,loan) do update set assignment_id=excluded.assignment_id,consent_version=excluded.consent_version,
    account_ids=excluded.account_ids,state='pending',prepared_by=auth.uid(),approved_by=null,revision=gen_random_uuid(),updated_at=now()
  returning * into out_row;
  perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner','corporate.recovery_prepared',null,null,
    jsonb_build_object('revision',out_row.revision,'assignment_id',out_row.assignment_id));
  return jsonb_build_object('state',out_row.state,'revision',out_row.revision);
end $$;
revoke all on function public.corporate_prepare_enterprise_recovery(uuid,uuid,text[],boolean) from public,anon;
grant execute on function public.corporate_prepare_enterprise_recovery(uuid,uuid,text[],boolean) to authenticated;

create function public.corporate_decide_enterprise_recovery(p_shop uuid,p_loan uuid,p_revision uuid,p_approve boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p corporate_private.enterprise_recovery_policies%rowtype; a record;
begin
  perform corporate_private.assert_recovery_owner(p_shop,p_loan);
  if p_approve is null then raise exception 'Decision required' using errcode='22023'; end if;
  perform 1 from public.agreements where shop=p_shop and id=p_loan for update;
  select * into p from corporate_private.enterprise_recovery_policies e where e.shop=p_shop and e.loan=p_loan for update;
  if not found or p.revision is distinct from p_revision then raise exception 'Policy changed; refresh' using errcode='22023'; end if;
  if p_approve then
    if p.state<>'pending' or p.prepared_by=auth.uid() then raise exception 'A different company owner with MFA must approve the pending configuration' using errcode='42501'; end if;
    select * into a from corporate_private.current_recovery_assignment(p_shop,p_loan);
    if not found or (a.assignment_id,a.consent_version) is distinct from (p.assignment_id,p.consent_version) then
      raise exception 'Assignment or employee notice changed; prepare again' using errcode='42501';
    end if;
    update corporate_private.enterprise_recovery_policies set state='approved',approved_by=auth.uid(),updated_at=now()
      where shop=p_shop and loan=p_loan returning * into p;
  else
    update corporate_private.enterprise_recovery_policies set state='disabled',account_ids='{}',updated_at=now()
      where shop=p_shop and loan=p_loan returning * into p;
  end if;
  perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner',
    case when p_approve then 'corporate.recovery_approved' else 'corporate.recovery_disabled' end,null,null,
    jsonb_build_object('revision',p.revision,'assignment_id',p.assignment_id));
  return jsonb_build_object('state',p.state,'revision',p.revision);
end $$;
revoke all on function public.corporate_decide_enterprise_recovery(uuid,uuid,uuid,boolean) from public,anon;
grant execute on function public.corporate_decide_enterprise_recovery(uuid,uuid,uuid,boolean) to authenticated;

-- Exact company assignment + renewable device credential, never a pairing QR
-- or borrower authentication. No account IDs returned to ordinary staff UI.
create function public.corporate_enterprise_recovery_by_token(p_agreement uuid,p_enrollment_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare caller record; p corporate_private.enterprise_recovery_policies%rowtype; a record;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement,p_enrollment_token);
  if not exists(select 1 from public.shops s where s.id=caller.shop and s.management_mode='corporate_mdm') or not exists(
    select 1 from emilock_private.device_enrollment_tokens t where t.shop=caller.shop and t.loan=p_agreement
      and t.credential_kind='enrolled_device' and t.token_sha256=encode(pg_catalog.sha256(convert_to(trim(p_enrollment_token),'UTF8')),'hex')
  ) then raise exception 'Corporate enrolled device required' using errcode='42501'; end if;
  select * into p from corporate_private.enterprise_recovery_policies e where e.shop=caller.shop and e.loan=p_agreement;
  if not found then return jsonb_build_object('action','none'); end if;
  if p.state='disabled' then return jsonb_build_object('action','clear','revision',p.revision); end if;
  if p.state<>'approved' then return jsonb_build_object('action','none'); end if;
  select * into a from corporate_private.current_recovery_assignment(caller.shop,p_agreement);
  if not found or (a.assignment_id,a.consent_version) is distinct from (p.assignment_id,p.consent_version) then
    return jsonb_build_object('action','clear','revision',p.revision);
  end if;
  return jsonb_build_object('action','approved','revision',p.revision,'account_ids',to_jsonb(p.account_ids));
end $$;
revoke all on function public.corporate_enterprise_recovery_by_token(uuid,text) from public;
grant execute on function public.corporate_enterprise_recovery_by_token(uuid,text) to anon,authenticated;

create function public.corporate_enterprise_recovery_status(p_shop uuid,p_loan uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare p corporate_private.enterprise_recovery_policies%rowtype; c public.device_capabilities%rowtype;
begin
  perform corporate_private.assert_recovery_owner(p_shop,p_loan);
  select * into p from corporate_private.enterprise_recovery_policies e where e.shop=p_shop and e.loan=p_loan;
  select * into c from public.device_capabilities e where e.shop=p_shop and e.loan=p_loan;
  return jsonb_build_object('state',coalesce(p.state,'not_configured'),'revision',p.revision,
    'can_approve',coalesce(p.state='pending' and p.prepared_by<>auth.uid(),false),
    'account_id_tails',coalesce((select jsonb_agg(right(x,4)) from unnest(p.account_ids) x),'[]'::jsonb),
    'assignment_eligible',exists(select 1 from corporate_private.current_recovery_assignment(p_shop,p_loan)),
    'evidence_at',c.verified_at,'fresh',coalesce(c.verified_at>=now()-interval '30 minutes',false),
    'frp_reported',coalesce(c.capability_matrix->>'frp_policy_active'='true',false),
    'readiness',c.capability_matrix->>'corporate_recovery_readiness',
    'result',c.capability_matrix->>'corporate_recovery_result',
    'probe_status',c.capability_matrix->'protection_probe_status');
end $$;
revoke all on function public.corporate_enterprise_recovery_status(uuid,uuid) from public,anon;
grant execute on function public.corporate_enterprise_recovery_status(uuid,uuid) to authenticated;
