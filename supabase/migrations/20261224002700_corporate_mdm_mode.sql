-- Safety Guard Corporate MDM Mode (Company-Owned Employee Sales Devices)
-- Keeps legacy consumer EMI shops ('emi_financing') strictly protected by RBI-2026
-- 30/60 DPD, formal notice, dispute hold, and ₹0 balance rules.
-- For shops explicitly configured as 'corporate_mdm', an aal2 owner can lock, unlock,
-- and release company-owned assets directly without fake EMI/DPD workarounds.
-- Background stealth location inserts remain strictly blocked by reject_background_location().

alter table public.shops
  add column if not exists management_mode text not null default 'emi_financing'
    check (management_mode in ('emi_financing', 'corporate_mdm'));

alter table public.agreements
  add column if not exists employee_code text,
  add column if not exists department text;

create or replace function emilock_private.borrower_status_by_token(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller record;
  res jsonb;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  select jsonb_build_object(
    'agreement_id', a.id,
    'enrollment_reference', a.enrollment_reference,
    'enrollment_status', a.enrollment_status,
    'credential_kind', t.credential_kind,
    'credential_expires_at', t.expires_at,
    'management_mode', s.management_mode,
    'employee_code', a.employee_code,
    'department', a.department,
    'shop_name', s.name,
    'shop_address', s.shop_address,
    'shop_phone', s.shop_phone,
    'shop_maps_url', s.shop_maps_url,
    'upi_vpa', s.upi_vpa,
    'gro_name', s.gro_name,
    'gro_email', s.gro_email,
    'gro_phone', s.gro_phone,
    'customer_name', c.name,
    'device_brand', d.brand,
    'device_model', d.model,
    'serial_tail', d.serial_tail,
    'price', a.price,
    'deposit', a.deposit,
    'fee', a.fee,
    'method', a.method,
    'bps', a.bps,
    'as_of', (now() at time zone 'Asia/Kolkata')::date,
    'balance', snap.balance,
    'dpd', snap.dpd,
    'on_hold', snap.on_hold,
    'policy_tier', snap.active_tier,
    'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
    'schedule', coalesce((
      select jsonb_agg(jsonb_build_object('seq', i.seq, 'day', i.due, 'amount', i.amount) order by i.seq)
      from public.installments i where i.shop = a.shop and i.loan = a.id
    ), '[]'),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'reference', e.ref,
        'amount', e.amount,
        'day', (e.posted at time zone 'Asia/Kolkata')::date,
        'mode', e.payment_mode
      ) order by e.posted desc)
      from public.entries e where e.shop = a.shop and e.loan = a.id
    ), '[]')
  ) into res
  from public.agreements a
  join emilock_private.device_enrollment_tokens t on t.shop = a.shop and t.loan = a.id
  join public.shops s on s.id = a.shop
  join public.customers c on c.shop = a.shop and c.id = a.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where a.shop = caller.shop and a.id = p_agreement;

  return res;
end $$;

create or replace function emilock_private.issue_device_control_command(
  p_shop uuid,
  p_loan uuid,
  p_action text,
  p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  shop_mode text;
  snap record;
  cmd_id uuid;
  sla timestamptz := null;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_action not in (
    'request_partial_restriction',
    'request_full_restriction',
    'restore_access',
    'release_permanently',
    'ring_phone',
    'stop_ring',
    'locate_device'
  ) or coalesce(length(trim(p_reason)), 0) not between 3 and 500
  then raise exception 'Invalid control command' using errcode = '22023'; end if;

  select s.management_mode into shop_mode
  from public.shops s
  where s.id = p_shop;
  if not found then raise exception 'Shop unavailable' using errcode = '42501'; end if;

  select a.device into loan_device
  from public.agreements a
  where a.shop = p_shop and a.id = p_loan
  for update;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  select * into snap from emilock_private.loan_compliance_snapshot(p_shop, p_loan);

  if snap.active_tier = 'released' and p_action not in ('release_permanently', 'stop_ring') then
    raise exception 'Device has already been permanently released' using errcode = 'EM108';
  end if;

  if shop_mode <> 'corporate_mdm' then
    if p_action = 'request_partial_restriction' then
      if snap.on_hold then
        raise exception 'Restrictions are blocked while a dispute is open' using errcode = 'EM101';
      end if;
      if snap.balance <= 0 then
        raise exception 'Agreement is fully paid' using errcode = 'EM102';
      end if;
      if snap.dpd < 30 then
        raise exception 'Partial restrictions are prohibited before 30 days past due' using errcode = 'EM103';
      end if;
      if not snap.has_partial_notice then
        raise exception 'Record a formal partial default notice before restricting' using errcode = 'EM104';
      end if;
    elsif p_action = 'request_full_restriction' then
      if snap.on_hold then
        raise exception 'Restrictions are blocked while a dispute is open' using errcode = 'EM101';
      end if;
      if snap.balance <= 0 then
        raise exception 'Agreement is fully paid' using errcode = 'EM102';
      end if;
      if snap.dpd < 60 then
        raise exception 'Full restrictions are prohibited before 60 days past due' using errcode = 'EM105';
      end if;
      if not snap.has_full_advance_notice then
        raise exception 'A 7-day advance notice is required before full restriction' using errcode = 'EM106';
      end if;
    elsif p_action = 'restore_access' then
      sla := now() + interval '1 hour';
    elsif p_action = 'release_permanently' then
      if snap.balance > 0 then
        raise exception 'Permanent release requires zero remaining balance' using errcode = 'EM107';
      end if;
      sla := now() + interval '1 hour';
    end if;
  elsif p_action in ('restore_access', 'release_permanently') then
    sla := now() + interval '1 hour';
  end if;

  -- Cancel previous pending command of the same family only.
  if p_action in ('ring_phone', 'stop_ring') then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action in ('ring_phone', 'stop_ring');
  elsif p_action = 'locate_device' then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action = 'locate_device';
  else
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action not in ('ring_phone', 'stop_ring', 'locate_device');
  end if;

  insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
  values (p_shop, p_loan, loan_device, p_action, 'pending', trim(p_reason), sla, auth.uid())
  returning id into cmd_id;

  return cmd_id;
end $$;

revoke all on function emilock_private.issue_device_control_command(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function emilock_private.issue_device_control_command(uuid, uuid, text, text) to authenticated;
revoke all on function emilock_private.borrower_status_by_token(uuid, text) from public, anon, authenticated;
grant execute on function emilock_private.borrower_status_by_token(uuid, text) to anon, authenticated;
