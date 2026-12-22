-- Migration #22: Owner-only safe Void / Cancel Wrong Sale
-- Preserves immutable financial_documents, append-only entries, and compliance_audit_logs.
-- Releases the device back to unsold/available inventory so the corrected sale can be re-created.

alter table public.agreements
  add column if not exists voided_at timestamptz,
  add column if not exists voided_by uuid,
  add column if not exists void_reason text check (void_reason is null or length(trim(void_reason)) between 5 and 500);

-- Replace table-wide unique(device) with partial unique index for active (non-voided) agreements
alter table public.agreements drop constraint if exists agreements_device_key;
create unique index if not exists agreements_active_device_uniq
  on public.agreements(device)
  where voided_at is null;

-- Keep retail_snapshot clean: exclude voided agreements from active loans and installment plans
create or replace function public.retail_snapshot(p_shop uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare access_role text;
begin
  select role into access_role from public.members where shop = p_shop and actor = auth.uid();
  if access_role is null then raise exception 'Forbidden' using errcode = '42501'; end if;
  if (select count(*) from public.installments where shop = p_shop) > 20000
    or (select count(*) from public.entries where shop = p_shop) > 10000
    or (select count(*) from public.customers where shop = p_shop) > 3000
    or (select count(*) from public.devices where shop = p_shop) > 3000
    or (select count(*) from public.cases where shop = p_shop) > 2000 then
    raise exception 'Workspace capacity exceeded' using errcode = '54000';
  end if;
  return jsonb_build_object(
    'today', (now() at time zone 'Asia/Kolkata')::date,
    'role', access_role,
    'customers', coalesce((select jsonb_agg(x) from (
      select id, name, phone_tail as phone, email, address, notes, consent_at
      from public.customers where shop = p_shop order by consent_at desc, name
    ) x), '[]'),
    'devices', coalesce((select jsonb_agg(x) from (
      select id, brand, model, serial_tail as serial, imei1_tail, imei2_tail, branch, sold, source
      from public.devices where shop = p_shop order by model
    ) x), '[]'),
    'loans', coalesce((select jsonb_agg(x) from (
      select a.*, a.first_due as start, c.name, c.phone_tail as phone,
        d.branch, d.brand, d.model, d.serial_tail as serial,
        d.imei1_tail, d.imei2_tail, d.source as device_source,
        (a.enrollment_token_expires_at is not null and a.enrollment_token_expires_at > now()) as has_active_token
      from public.agreements a
      join public.customers c on a.customer = c.id
      join public.devices d on a.device = d.id
      where a.shop = p_shop and a.voided_at is null
      order by a.accepted_at desc
    ) x), '[]'),
    'plan', coalesce((select jsonb_agg(x) from (
      select i.loan, i.seq, i.due as day, i.amount
      from public.installments i
      join public.agreements a on a.shop = i.shop and a.id = i.loan
      where i.shop = p_shop and a.voided_at is null
      order by i.seq
    ) x), '[]'),
    'payments', coalesce((select jsonb_agg(x) from (
      select e.*, (e.posted at time zone 'Asia/Kolkata')::date as day
      from public.entries e
      join public.agreements a on a.shop = e.shop and a.id = e.loan
      where e.shop = p_shop and a.voided_at is null
      order by e.posted desc
    ) x), '[]'),
    'cases', coalesce((select jsonb_agg(x) from (
      select c.*
      from public.cases c
      join public.agreements a on a.shop = c.shop and a.id = c.loan
      where c.shop = p_shop and a.voided_at is null
      order by c.opened desc
    ) x), '[]')
  );
end $$;

-- Update duplicate device check so voided sales do not block re-selling the corrected phone
create or replace function emilock_private.check_device_identifiers(
  p_shop uuid,
  p_serial text,
  p_imei1 text default null,
  p_imei2 text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_serial text := nullif(upper(trim(coalesce(p_serial, ''))), '');
  v_imei1 text := nullif(trim(coalesce(p_imei1, '')), '');
  v_imei2 text := nullif(trim(coalesce(p_imei2, '')), '');
  existing public.devices%rowtype;
  has_loan boolean;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier', 'clerk')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select * into existing
  from public.devices d
  where d.shop = p_shop and (
    (v_serial is not null and upper(d.serial) = v_serial)
    or (v_imei1 is not null and (d.imei1 = v_imei1 or d.imei2 = v_imei1))
    or (v_imei2 is not null and (d.imei1 = v_imei2 or d.imei2 = v_imei2))
  )
  order by d.sold desc
  limit 1;

  if not found then
    return jsonb_build_object('match', 'none');
  end if;

  select exists (
    select 1 from public.agreements a
    where a.shop = p_shop and a.device = existing.id and a.voided_at is null
  ) into has_loan;

  if existing.sold or has_loan then
    return jsonb_build_object(
      'match', 'duplicate_sold',
      'device_id', existing.id,
      'model', existing.model,
      'serial_tail', existing.serial_tail,
      'imei1_tail', existing.imei1_tail,
      'branch', existing.branch
    );
  end if;

  return jsonb_build_object(
    'match', 'available_inventory',
    'device_id', existing.id,
    'brand', existing.brand,
    'model', existing.model,
    'serial_tail', existing.serial_tail,
    'imei1_tail', existing.imei1_tail,
    'imei2_tail', existing.imei2_tail,
    'branch', existing.branch
  );
end $$;

-- Owner AAL2-only RPC to safely void a mistakenly entered sale with zero net collected payments.
create or replace function emilock_private.void_wrong_sale(
  p_shop uuid,
  p_loan uuid,
  p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_agr public.agreements%rowtype;
  v_paid bigint;
  v_open_cases int;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'Reason must be between 5 and 500 characters' using errcode = '22023';
  end if;

  select * into v_agr
  from public.agreements
  where shop = p_shop and id = p_loan
  for update;

  if not found or v_agr.voided_at is not null then
    raise exception 'Active agreement not found' using errcode = '22023';
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.entries
  where shop = p_shop and loan = p_loan;

  if v_paid <> 0 then
    raise exception 'Reverse all collected payments before voiding this sale' using errcode = '22023';
  end if;

  select count(*) into v_open_cases
  from public.cases
  where shop = p_shop and loan = p_loan and resolution is null;

  if v_open_cases > 0 then
    raise exception 'Resolve open disputes before voiding this sale' using errcode = '22023';
  end if;

  -- Cancel pending device commands & revoke enrollment sessions/tokens
  update public.device_control_commands
  set status = 'cancelled',
      completion_source = 'cancelled',
      provider_confirmed = false,
      completed_at = now()
  where shop = p_shop and loan = p_loan and status = 'pending';

  update public.device_commands
  set status = 'FAILED',
      failed_reason = 'Agreement voided by owner'
  where shop = p_shop and loan = p_loan and status in ('QUEUED', 'DELIVERED');

  update emilock_private.enrollment_qr_sessions
  set status = 'revoked',
      revoked_at = now()
  where shop = p_shop and loan = p_loan and status = 'issued';

  delete from emilock_private.device_enrollment_tokens
  where shop = p_shop and loan = p_loan;

  update public.agreements
  set voided_at = now(),
      voided_by = auth.uid(),
      void_reason = v_reason,
      enrollment_token_expires_at = null
  where shop = p_shop and id = p_loan;

  -- Release device back to unsold/available inventory
  update public.devices
  set sold = false
  where shop = p_shop and id = v_agr.device;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'agreement.voided',
    'active', 'voided',
    jsonb_build_object(
      'reason', v_reason,
      'customer', v_agr.customer,
      'device', v_agr.device,
      'price', v_agr.price,
      'deposit', v_agr.deposit,
      'fee', v_agr.fee,
      'bps', v_agr.bps,
      'months', v_agr.months,
      'signer', v_agr.signer
    )
  );
end $$;

create or replace function public.void_wrong_sale(
  p_shop uuid,
  p_loan uuid,
  p_reason text
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.void_wrong_sale(p_shop, p_loan, p_reason);
$$;

revoke execute on function
  emilock_private.void_wrong_sale(uuid, uuid, text),
  public.void_wrong_sale(uuid, uuid, text)
  from public, anon, authenticated;

grant execute on function
  emilock_private.void_wrong_sale(uuid, uuid, text),
  public.void_wrong_sale(uuid, uuid, text)
  to authenticated;
