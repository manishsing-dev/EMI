-- An idempotent settled-agreement release entry point for administrative clients.
-- Read status from delivery and verified receipts, without returning device credentials.
create function public.admin_device_release(p_shop uuid, p_loan uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  access_role text;
  agreement public.agreements%rowtype;
  receipt emilock_private.release_receipts%rowtype;
  delivery public.device_commands%rowtype;
  request_id uuid;
  eligible boolean;
begin
  select role into access_role from public.members where shop=p_shop and actor=auth.uid();
  if (auth.jwt()->>'aal') is distinct from 'aal2' or
     coalesce(access_role,'') not in ('owner','cashier') or
     (p_reason is not null and access_role <> 'owner') then
    raise exception 'Forbidden' using errcode='42501';
  end if;

  select * into agreement from public.agreements
    where shop=p_shop and id=p_loan for update;
  if not found then raise exception 'Agreement unavailable' using errcode='42501'; end if;

  select * into receipt from emilock_private.release_receipts
    where loan=p_loan order by confirmed_at desc, command_id limit 1;
  if found then
    return jsonb_build_object('status','confirmed','eligible',false,
      'reference',receipt.command_id,'confirmed_at',receipt.confirmed_at);
  end if;

  select * into delivery from public.device_commands
    where shop=p_shop and loan=p_loan and command_type='RELEASE_DEVICE'
    order by seq desc limit 1;
  if delivery.status in ('QUEUED','DELIVERED') then
    return jsonb_build_object('status',lower(delivery.status),'eligible',false,'reference',delivery.id);
  end if;

  select coalesce(access_role='owner' and agreement.voided_at is null and agreement.cancelled_at is null
    and snap.balance=0 and not snap.on_hold and exists (
      select 1 from emilock_private.device_enrollment_tokens t
      where t.shop=p_shop and t.loan=p_loan and t.expires_at>now()
    ),false) into eligible
  from emilock_private.loan_compliance_snapshot(p_shop,p_loan) snap;

  if p_reason is null then
    return jsonb_build_object('status',case when delivery.status='FAILED' then 'failed' else 'unconfirmed' end,
      'eligible',coalesce(eligible,false));
  end if;
  if eligible is distinct from true then
    raise exception 'Agreement is ineligible for release' using errcode='22023';
  end if;

  request_id := emilock_private.issue_device_control_command(p_shop,p_loan,'release_permanently',p_reason);
  return jsonb_build_object('status','requested','eligible',false,'reference',request_id);
end $$;

revoke all on function public.admin_device_release(uuid,uuid,text) from public,anon;
grant execute on function public.admin_device_release(uuid,uuid,text) to authenticated;
