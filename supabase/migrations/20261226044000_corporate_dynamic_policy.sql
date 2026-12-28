-- Opt-in dynamic policies are separate from retail and existing remote recovery
-- commands. All previously stored policy rows remain disabled until explicitly
-- opted in by an owner with MFA. No company data is seeded or modified.
alter table public.corporate_device_policies
  add column enforce_policy boolean not null default false,
  add column policy_revision uuid not null default gen_random_uuid(),
  add column apps_control_disabled boolean not null default false,
  add column uninstall_apps_disabled boolean not null default false,
  add column config_date_time_disabled boolean not null default false;

create function public.corporate_save_managed_policy(p_shop uuid,p_loan uuid,p_policy jsonb,p_enforce boolean,p_confirmed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare row_data jsonb; out_row public.corporate_device_policies%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
    select 1 from public.members m join public.shops s on s.id=m.shop
    where m.shop=p_shop and m.actor=auth.uid() and m.role='owner' and s.management_mode='corporate_mdm'
  ) then raise exception 'Corporate owner with MFA required' using errcode='42501'; end if;
  if p_enforce is null or (p_enforce and p_confirmed is distinct from true) then
    raise exception 'Confirm the company ownership and recovery impact before opting in' using errcode='22023';
  end if;
  if p_loan is not null then
    perform corporate_private.assert_recovery_owner(p_shop,p_loan);
    if p_enforce and not exists(select 1 from corporate_private.current_recovery_assignment(p_shop,p_loan)) then
      raise exception 'Active company assignment and current employee notice required' using errcode='42501';
    end if;
  end if;
  -- Existing RPC preserves all fields/validation and audit semantics. A legacy
  -- caller cannot activate a policy merely by saving an old row.
  -- Omitted toggle values are explicitly OFF; do not inherit the legacy
  -- hardening defaults of the old upsert RPC when opting into this engine.
  p_policy := coalesce(p_policy,'{}'::jsonb) || jsonb_build_object(
    'factory_reset_disabled',coalesce((p_policy->>'factory_reset_disabled')::boolean,false),
    'safe_boot_disabled',coalesce((p_policy->>'safe_boot_disabled')::boolean,false),
    'debugging_features_disabled',coalesce((p_policy->>'debugging_features_disabled')::boolean,false),
    'unknown_sources_disabled',coalesce((p_policy->>'unknown_sources_disabled')::boolean,false),
    'add_user_disabled',coalesce((p_policy->>'add_user_disabled')::boolean,false));
  row_data := public.corporate_upsert_policy(p_shop,p_loan,p_policy);
  update public.corporate_device_policies set enforce_policy=p_enforce,policy_revision=gen_random_uuid(),
    apps_control_disabled=coalesce((p_policy->>'apps_control_disabled')::boolean,false),
    uninstall_apps_disabled=coalesce((p_policy->>'uninstall_apps_disabled')::boolean,false),
    config_date_time_disabled=coalesce((p_policy->>'config_date_time_disabled')::boolean,false)
    where id=(row_data->>'id')::uuid returning * into out_row;
  perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner','corporate.managed_policy_saved',null,null,
    jsonb_build_object('revision',out_row.policy_revision,'enforce',out_row.enforce_policy));
  return to_jsonb(out_row);
end $$;
revoke all on function public.corporate_save_managed_policy(uuid,uuid,jsonb,boolean,boolean) from public,anon;
grant execute on function public.corporate_save_managed_policy(uuid,uuid,jsonb,boolean,boolean) to authenticated;

create function public.corporate_effective_policy_by_token(p_agreement uuid,p_enrollment_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare caller record; p public.corporate_device_policies%rowtype; policies jsonb;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement,p_enrollment_token);
  if not exists(select 1 from public.shops s where s.id=caller.shop and s.management_mode='corporate_mdm') then
    return jsonb_build_object('enforce',false,'configured',false,'policies','{}'::jsonb);
  end if;
  if not exists(select 1 from emilock_private.device_enrollment_tokens t
    where t.shop=caller.shop and t.loan=p_agreement and t.credential_kind='enrolled_device'
      and t.token_sha256=encode(pg_catalog.sha256(convert_to(trim(p_enrollment_token),'UTF8')),'hex')) then
    return jsonb_build_object('enforce',false,'configured',false,'policies','{}'::jsonb);
  end if;
  select * into p from public.corporate_device_policies q
    where q.shop=caller.shop and (q.loan=p_agreement or q.loan is null) order by q.loan nulls last limit 1;
  if not found then return jsonb_build_object('enforce',false,'configured',false,'policies','{}'::jsonb); end if;
  if not p.enforce_policy or not exists(select 1 from corporate_private.current_recovery_assignment(caller.shop,p_agreement)) then
    return jsonb_build_object('enforce',false,'configured',true,'revision',p.policy_revision,'policies','{}'::jsonb);
  end if;
  -- Allowlist only settings with implemented reversible, OS-observed controls;
  -- no kiosk, wipe, network lockdown, passwords or FRP account IDs on this RPC.
  policies:=jsonb_build_object(
    'camera_disabled',p.camera_disabled,'screenshots_disabled',p.screenshots_disabled,
    'usb_file_transfer_disabled',p.usb_file_transfer_disabled,'external_storage_disabled',p.external_storage_disabled,
    'bluetooth_sharing_disabled',p.bluetooth_sharing_disabled,'printing_disabled',p.printing_disabled,
    'unknown_sources_disabled',p.unknown_sources_disabled,'hotspot_disabled',p.hotspot_disabled,
    'factory_reset_disabled',p.factory_reset_disabled,'safe_boot_disabled',p.safe_boot_disabled,
    'debugging_features_disabled',p.debugging_features_disabled,'add_user_disabled',p.add_user_disabled,
    'modify_accounts_disabled',p.modify_accounts_disabled,
    'apps_control_disabled',p.apps_control_disabled,'uninstall_apps_disabled',p.uninstall_apps_disabled,
    'config_date_time_disabled',p.config_date_time_disabled);
  return jsonb_build_object('enforce',true,'configured',true,'revision',p.policy_revision,'policies',policies);
end $$;
revoke all on function public.corporate_effective_policy_by_token(uuid,text) from public;
grant execute on function public.corporate_effective_policy_by_token(uuid,text) to anon,authenticated;

create or replace function public.corporate_enterprise_recovery_status(p_shop uuid,p_loan uuid)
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
    'probe_status',c.capability_matrix->'protection_probe_status',
    'capability_inspector',c.capability_matrix->'device_capability_inspector',
    'dynamic_policy',c.capability_matrix->'dynamic_policy');
end $$;
revoke all on function public.corporate_enterprise_recovery_status(uuid,uuid) from public,anon;
grant execute on function public.corporate_enterprise_recovery_status(uuid,uuid) to authenticated;

-- Offline is review evidence only. No record, balance, release or command changes.
alter table public.corporate_company_settings
  add column offline_review_hours integer not null default 48 check (offline_review_hours between 24 and 168);
create function public.corporate_set_offline_review_hours(p_shop uuid,p_hours integer)
returns integer language plpgsql security definer set search_path='' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
    select 1 from public.members m join public.shops s on s.id=m.shop
    where m.shop=p_shop and m.actor=auth.uid() and m.role='owner' and s.management_mode='corporate_mdm'
  ) then raise exception 'Corporate owner with MFA required' using errcode='42501'; end if;
  if p_hours is null or p_hours not between 24 and 168 then raise exception 'Choose 24 to 168 hours' using errcode='22023'; end if;
  insert into public.corporate_company_settings(shop,offline_review_hours) values(p_shop,p_hours)
  on conflict(shop) do update set offline_review_hours=excluded.offline_review_hours;
  perform emilock_private.write_compliance_audit(p_shop,null,'owner','corporate.offline_review_threshold',null,null,jsonb_build_object('hours',p_hours));
  return p_hours;
end $$;
revoke all on function public.corporate_set_offline_review_hours(uuid,integer) from public,anon;
grant execute on function public.corporate_set_offline_review_hours(uuid,integer) to authenticated;
