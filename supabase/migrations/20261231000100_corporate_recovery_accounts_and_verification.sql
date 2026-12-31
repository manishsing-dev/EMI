-- Full-fledged Enterprise Factory Reset Protection (EFRP) setup for
-- company-owned Safety Guard workspaces only.
-- Stores ONLY corporate reference email labels and numeric Google Account IDs
-- (never Google passwords, app passwords, or OAuth tokens).
-- Dual-owner MFA approval, active assignment, employee notice, and safe
-- permanent release requirements from 20261226043000 remain unchanged.

create table if not exists corporate_private.company_recovery_accounts (
  shop uuid primary key references public.shops(id) on delete cascade,
  primary_label text not null check (
    char_length(trim(primary_label)) between 3 and 160
    and trim(primary_label) ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  primary_account_id text not null check (primary_account_id ~ '^[1-9][0-9]{9,29}$'),
  backup_label text not null check (
    char_length(trim(backup_label)) between 3 and 160
    and trim(backup_label) ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
  ),
  backup_account_id text not null check (backup_account_id ~ '^[1-9][0-9]{9,29}$'),
  accounts_created_over_72h boolean not null default false,
  configured_by uuid not null,
  configured_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (primary_account_id <> backup_account_id),
  check (lower(trim(primary_label)) <> lower(trim(backup_label)))
);
alter table corporate_private.company_recovery_accounts enable row level security;
revoke all on corporate_private.company_recovery_accounts from public, anon, authenticated;

create table if not exists corporate_private.enterprise_recovery_reset_tests (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  policy_revision uuid,
  outcome text not null check (outcome in ('passed', 'failed')),
  reset_method text not null check (reset_method in ('recovery_menu', 'fastboot_wipe', 'settings_reset', 'other')),
  android_version text not null check (char_length(trim(android_version)) between 1 and 40),
  device_model text not null check (char_length(trim(device_model)) between 1 and 120),
  notes text not null default '' check (char_length(notes) <= 500),
  tested_by uuid not null,
  tested_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id) on delete cascade
);
create index if not exists idx_enterprise_recovery_reset_tests_loan_time
  on corporate_private.enterprise_recovery_reset_tests (shop, loan, tested_at desc);
alter table corporate_private.enterprise_recovery_reset_tests enable row level security;
revoke all on corporate_private.enterprise_recovery_reset_tests from public, anon, authenticated;

alter table corporate_private.enterprise_recovery_policies
  add column if not exists account_labels text[] not null default '{}';

create or replace function corporate_private.assert_company_recovery_owner(p_shop uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members m join public.shops s on s.id = m.shop
    where m.shop = p_shop and m.actor = auth.uid() and m.role = 'owner'
      and s.management_mode = 'corporate_mdm'
  ) then
    raise exception 'Company owner with MFA required' using errcode = '42501';
  end if;
end $$;
revoke all on function corporate_private.assert_company_recovery_owner(uuid) from public, anon, authenticated;

create or replace function public.corporate_get_company_recovery_accounts(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare d corporate_private.company_recovery_accounts%rowtype;
begin
  perform corporate_private.assert_company_recovery_owner(p_shop);
  select * into d from corporate_private.company_recovery_accounts c where c.shop = p_shop;
  if not found then
    return jsonb_build_object(
      'configured', false,
      'primary_label', null,
      'primary_id_tail', null,
      'backup_label', null,
      'backup_id_tail', null,
      'accounts_created_over_72h', false,
      'eligible_72h', false,
      'configured_at', null,
      'updated_at', null
    );
  end if;
  return jsonb_build_object(
    'configured', true,
    'primary_label', d.primary_label,
    'primary_id_tail', right(d.primary_account_id, 4),
    'backup_label', d.backup_label,
    'backup_id_tail', right(d.backup_account_id, 4),
    'accounts_created_over_72h', d.accounts_created_over_72h,
    'eligible_72h', (d.accounts_created_over_72h or now() >= d.configured_at + interval '72 hours'),
    'configured_at', d.configured_at,
    'updated_at', d.updated_at
  );
end $$;
revoke all on function public.corporate_get_company_recovery_accounts(uuid) from public, anon;
grant execute on function public.corporate_get_company_recovery_accounts(uuid) to authenticated;

create or replace function public.corporate_save_company_recovery_accounts(
  p_shop uuid,
  p_primary_email text,
  p_primary_account_id text,
  p_backup_email text,
  p_backup_account_id text,
  p_accounts_over_72h boolean,
  p_confirmed boolean
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_primary_email text := lower(trim(coalesce(p_primary_email, '')));
  v_backup_email text := lower(trim(coalesce(p_backup_email, '')));
  v_primary_id text := trim(coalesce(p_primary_account_id, ''));
  v_backup_id text := trim(coalesce(p_backup_account_id, ''));
begin
  perform corporate_private.assert_company_recovery_owner(p_shop);
  if p_confirmed is distinct from true then
    raise exception 'Confirm company ownership and secure password storage before saving' using errcode = '22023';
  end if;
  if char_length(v_primary_email) not between 3 and 160
    or char_length(v_backup_email) not between 3 and 160
    or v_primary_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    or v_backup_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    or v_primary_email = v_backup_email then
    raise exception 'Two distinct valid company recovery email labels are required' using errcode = '22023';
  end if;
  if v_primary_id !~ '^[1-9][0-9]{9,29}$'
    or v_backup_id !~ '^[1-9][0-9]{9,29}$'
    or v_primary_id = v_backup_id then
    raise exception 'Two distinct numeric Google Account IDs (10-30 digits) are required' using errcode = '22023';
  end if;
  insert into corporate_private.company_recovery_accounts (
    shop, primary_label, primary_account_id, backup_label, backup_account_id,
    accounts_created_over_72h, configured_by, configured_at, updated_at
  ) values (
    p_shop, v_primary_email, v_primary_id, v_backup_email, v_backup_id,
    coalesce(p_accounts_over_72h, false), auth.uid(), now(), now()
  )
  on conflict (shop) do update set
    primary_label = excluded.primary_label,
    primary_account_id = excluded.primary_account_id,
    backup_label = excluded.backup_label,
    backup_account_id = excluded.backup_account_id,
    accounts_created_over_72h = excluded.accounts_created_over_72h,
    configured_by = auth.uid(),
    configured_at = case
      when corporate_private.company_recovery_accounts.primary_account_id = excluded.primary_account_id
        and corporate_private.company_recovery_accounts.backup_account_id = excluded.backup_account_id
      then corporate_private.company_recovery_accounts.configured_at
      else now()
    end,
    updated_at = now();
  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'corporate.recovery_accounts_saved', null, null,
    jsonb_build_object(
      'primary_label', v_primary_email,
      'primary_tail', right(v_primary_id, 4),
      'backup_label', v_backup_email,
      'backup_tail', right(v_backup_id, 4),
      'accounts_over_72h', coalesce(p_accounts_over_72h, false)
    )
  );
  return public.corporate_get_company_recovery_accounts(p_shop);
end $$;
revoke all on function public.corporate_save_company_recovery_accounts(uuid, text, text, text, text, boolean, boolean) from public, anon;
grant execute on function public.corporate_save_company_recovery_accounts(uuid, text, text, text, text, boolean, boolean) to authenticated;

create or replace function public.corporate_clear_company_recovery_accounts(p_shop uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  perform corporate_private.assert_company_recovery_owner(p_shop);
  delete from corporate_private.company_recovery_accounts where shop = p_shop;
  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'corporate.recovery_accounts_cleared', null, null, '{}'::jsonb
  );
  return public.corporate_get_company_recovery_accounts(p_shop);
end $$;
revoke all on function public.corporate_clear_company_recovery_accounts(uuid) from public, anon;
grant execute on function public.corporate_clear_company_recovery_accounts(uuid) to authenticated;

-- Keep manual preparation compatible while clearing stale labels on override.
create or replace function public.corporate_prepare_enterprise_recovery(p_shop uuid,p_loan uuid,p_account_ids text[],p_confirmed boolean)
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
  if exists(select 1 from corporate_private.enterprise_recovery_policies p where p.shop=p_shop and p.loan=p_loan and p.state='disabled' and p.approved_by is not null) and not exists (
    select 1 from public.device_capabilities c join corporate_private.enterprise_recovery_policies p on (p.shop,p.loan)=(c.shop,c.loan)
    where c.shop=p_shop and c.loan=p_loan and c.verified_at>=p.updated_at
      and c.capability_matrix->>'corporate_recovery_result'='CLEARED'
      and c.capability_matrix->>'frp_policy_active'='false'
  ) then raise exception 'Wait for verified enterprise policy removal before changing configuration' using errcode='22023'; end if;
  insert into corporate_private.enterprise_recovery_policies(shop,loan,assignment_id,consent_version,account_ids,account_labels,prepared_by)
    values(p_shop,p_loan,a.assignment_id,a.consent_version,p_account_ids,'{}',auth.uid())
  on conflict(shop,loan) do update set assignment_id=excluded.assignment_id,consent_version=excluded.consent_version,
    account_ids=excluded.account_ids,account_labels='{}',state='pending',prepared_by=auth.uid(),approved_by=null,revision=gen_random_uuid(),updated_at=now()
  returning * into out_row;
  perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner','corporate.recovery_prepared',null,null,
    jsonb_build_object('revision',out_row.revision,'assignment_id',out_row.assignment_id));
  return jsonb_build_object('state',out_row.state,'revision',out_row.revision);
end $$;
revoke all on function public.corporate_prepare_enterprise_recovery(uuid,uuid,text[],boolean) from public,anon;
grant execute on function public.corporate_prepare_enterprise_recovery(uuid,uuid,text[],boolean) to authenticated;

create or replace function public.corporate_prepare_enterprise_recovery_from_defaults(
  p_shop uuid,
  p_loan uuid,
  p_confirmed boolean
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  d corporate_private.company_recovery_accounts%rowtype;
  prepared jsonb;
begin
  perform corporate_private.assert_recovery_owner(p_shop, p_loan);
  if p_confirmed is distinct from true then
    raise exception 'Confirm company ownership, recovery account access, and employee notice' using errcode = '22023';
  end if;
  select * into d from corporate_private.company_recovery_accounts c where c.shop = p_shop;
  if not found then
    raise exception 'Configure company recovery accounts in Company Setup first' using errcode = '22023';
  end if;
  prepared := public.corporate_prepare_enterprise_recovery(
    p_shop,
    p_loan,
    array[d.primary_account_id, d.backup_account_id],
    true
  );
  update corporate_private.enterprise_recovery_policies
    set account_labels = array[d.primary_label, d.backup_label]
    where shop = p_shop and loan = p_loan and revision = (prepared->>'revision')::uuid;
  return prepared;
end $$;
revoke all on function public.corporate_prepare_enterprise_recovery_from_defaults(uuid, uuid, boolean) from public, anon;
grant execute on function public.corporate_prepare_enterprise_recovery_from_defaults(uuid, uuid, boolean) to authenticated;

-- Clear labels alongside account IDs when disabling a policy.
create or replace function public.corporate_decide_enterprise_recovery(p_shop uuid,p_loan uuid,p_revision uuid,p_approve boolean)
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
    update corporate_private.enterprise_recovery_policies set state='disabled',account_ids='{}',account_labels='{}',updated_at=now()
      where shop=p_shop and loan=p_loan returning * into p;
  end if;
  perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner',
    case when p_approve then 'corporate.recovery_approved' else 'corporate.recovery_disabled' end,null,null,
    jsonb_build_object('revision',p.revision,'assignment_id',p.assignment_id));
  return jsonb_build_object('state',p.state,'revision',p.revision);
end $$;
revoke all on function public.corporate_decide_enterprise_recovery(uuid,uuid,uuid,boolean) from public,anon;
grant execute on function public.corporate_decide_enterprise_recovery(uuid,uuid,uuid,boolean) to authenticated;

create or replace function public.corporate_record_recovery_reset_test(
  p_shop uuid,
  p_loan uuid,
  p_outcome text,
  p_reset_method text,
  p_android_version text,
  p_device_model text,
  p_notes text default ''
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  v_rev uuid;
  v_row corporate_private.enterprise_recovery_reset_tests%rowtype;
  v_ver text := trim(coalesce(p_android_version, ''));
  v_model text := trim(coalesce(p_device_model, ''));
  v_notes text := trim(coalesce(p_notes, ''));
begin
  perform corporate_private.assert_recovery_owner(p_shop, p_loan);
  if p_outcome not in ('passed', 'failed') then
    raise exception 'Outcome must be passed or failed' using errcode = '22023';
  end if;
  if p_reset_method not in ('recovery_menu', 'fastboot_wipe', 'settings_reset', 'other') then
    raise exception 'Invalid reset method' using errcode = '22023';
  end if;
  if char_length(v_ver) not between 1 and 40 or char_length(v_model) not between 1 and 120 then
    raise exception 'Android version and device model are required' using errcode = '22023';
  end if;
  if char_length(v_notes) > 500 then
    raise exception 'Notes must be 500 characters or fewer' using errcode = '22023';
  end if;
  select e.revision into v_rev
    from corporate_private.enterprise_recovery_policies e
    where e.shop = p_shop and e.loan = p_loan and e.state = 'approved';
  insert into corporate_private.enterprise_recovery_reset_tests (
    shop, loan, policy_revision, outcome, reset_method, android_version, device_model, notes, tested_by
  ) values (
    p_shop, p_loan, v_rev, p_outcome, p_reset_method, v_ver, v_model, v_notes, auth.uid()
  )
  returning * into v_row;
  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'corporate.recovery_reset_test_recorded', null, null,
    jsonb_build_object(
      'test_id', v_row.id,
      'policy_revision', v_row.policy_revision,
      'outcome', v_row.outcome,
      'reset_method', v_row.reset_method,
      'android_version', v_row.android_version,
      'device_model', v_row.device_model
    )
  );
  return jsonb_build_object(
    'id', v_row.id,
    'policy_revision', v_row.policy_revision,
    'outcome', v_row.outcome,
    'reset_method', v_row.reset_method,
    'android_version', v_row.android_version,
    'device_model', v_row.device_model,
    'notes', v_row.notes,
    'tested_at', v_row.tested_at
  );
end $$;
revoke all on function public.corporate_record_recovery_reset_test(uuid, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.corporate_record_recovery_reset_test(uuid, uuid, text, text, text, text, text) to authenticated;

-- Backwards-compatible status extension: keeps all existing keys unchanged and
-- adds reference email labels, masked company defaults, and latest reset test.
create or replace function public.corporate_enterprise_recovery_status(p_shop uuid,p_loan uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  p corporate_private.enterprise_recovery_policies%rowtype;
  c public.device_capabilities%rowtype;
  d corporate_private.company_recovery_accounts%rowtype;
  t corporate_private.enterprise_recovery_reset_tests%rowtype;
  v_defaults jsonb;
  v_test jsonb := null;
begin
  perform corporate_private.assert_recovery_owner(p_shop,p_loan);
  select * into p from corporate_private.enterprise_recovery_policies e where e.shop=p_shop and e.loan=p_loan;
  select * into c from public.device_capabilities e where e.shop=p_shop and e.loan=p_loan;
  select * into d from corporate_private.company_recovery_accounts e where e.shop=p_shop;
  if d.shop is not null then
    v_defaults := jsonb_build_object(
      'configured', true,
      'primary_label', d.primary_label,
      'primary_id_tail', right(d.primary_account_id, 4),
      'backup_label', d.backup_label,
      'backup_id_tail', right(d.backup_account_id, 4),
      'eligible_72h', (d.accounts_created_over_72h or now() >= d.configured_at + interval '72 hours')
    );
  else
    v_defaults := jsonb_build_object('configured', false);
  end if;
  select * into t from corporate_private.enterprise_recovery_reset_tests r
    where r.shop = p_shop and r.loan = p_loan
    order by r.tested_at desc limit 1;
  if t.id is not null then
    v_test := jsonb_build_object(
      'id', t.id,
      'policy_revision', t.policy_revision,
      'matches_revision', (p.revision is not null and t.policy_revision = p.revision),
      'outcome', t.outcome,
      'reset_method', t.reset_method,
      'untrusted_reset', t.reset_method in ('recovery_menu', 'fastboot_wipe'),
      'android_version', t.android_version,
      'device_model', t.device_model,
      'notes', t.notes,
      'tested_at', t.tested_at
    );
  end if;
  return jsonb_build_object(
    'state',coalesce(p.state,'not_configured'),
    'revision',p.revision,
    'can_approve',coalesce(p.state='pending' and p.prepared_by<>auth.uid(),false),
    'account_id_tails',coalesce((select jsonb_agg(right(x,4)) from unnest(p.account_ids) x),'[]'::jsonb),
    'account_labels',coalesce(to_jsonb(p.account_labels),'[]'::jsonb),
    'company_defaults',v_defaults,
    'latest_reset_test',v_test,
    'assignment_eligible',exists(select 1 from corporate_private.current_recovery_assignment(p_shop,p_loan)),
    'evidence_at',c.verified_at,
    'fresh',coalesce(c.verified_at>=now()-interval '30 minutes',false),
    'frp_reported',coalesce(c.capability_matrix->>'frp_policy_active'='true',false),
    'readiness',c.capability_matrix->>'corporate_recovery_readiness',
    'result',c.capability_matrix->>'corporate_recovery_result',
    'probe_status',c.capability_matrix->'protection_probe_status',
    'capability_inspector',c.capability_matrix->'device_capability_inspector',
    'dynamic_policy',c.capability_matrix->'dynamic_policy'
  );
end $$;
revoke all on function public.corporate_enterprise_recovery_status(uuid,uuid) from public,anon;
grant execute on function public.corporate_enterprise_recovery_status(uuid,uuid) to authenticated;
