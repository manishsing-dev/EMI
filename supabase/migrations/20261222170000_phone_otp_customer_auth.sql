-- Migration #20: Phone-First Customer Auth (Email Completely Optional + Supabase Phone OTP)
-- 1. Preserves staff/admin email + password + AAL2 MFA auth completely separate.
-- 2. Preserves all existing email-verified customer accounts identically.
-- 3. Enables verified phone-OTP customers (auth.users.phone_confirmed_at IS NOT NULL)
--    to claim access, redeem single-use customer_link QR sessions (strictly verifying
--    intended customer phone OR email), read statements/documents/policies, and raise disputes.
-- 4. Never generates fake/placeholder email addresses.

-- Helper: normalize any phone representation (+91, 91, 0091, spaces, hyphens) to 10-digit Indian mobile
create or replace function emilock_private.normalize_indian_mobile(p_raw text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  d text := regexp_replace(coalesce(p_raw, ''), '\D', '', 'g');
begin
  if length(d) = 12 and left(d, 2) = '91' then d := substr(d, 3);
  elsif length(d) = 13 and left(d, 3) = '091' then d := substr(d, 4);
  elsif length(d) = 14 and left(d, 4) = '0091' then d := substr(d, 5);
  elsif length(d) = 11 and left(d, 1) = '0' then d := substr(d, 2);
  end if;
  return case when d ~ '^[0-9]{10}$' then d else '' end;
end $$;

-- 1. Updated claim_customer_access(): email invites OR verified phone-OTP match (staff excluded!)
create or replace function emilock_private.claim_customer_access()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or exists (select 1 from public.members where actor = auth.uid()) then
    return;
  end if;

  -- Path A: existing verified email invitation (unchanged)
  with claimed_email as (
    delete from emilock_private.customer_access_invites i
    using auth.users u
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and u.email is not null
      and lower(u.email) = i.email
      and i.expires_at > now()
      and not exists (
        select 1 from emilock_private.customer_accounts a
        where a.shop = i.shop and (a.customer = i.customer or a.account = u.id)
      )
    returning i.shop, i.customer
  )
  insert into emilock_private.customer_accounts(shop, customer, account, linked_by)
  select shop, customer, auth.uid(), auth.uid() from claimed_email
  on conflict do nothing;

  -- Path B: verified Supabase Phone OTP match (no email required!)
  insert into emilock_private.customer_accounts(shop, customer, account, linked_by)
  select c.shop, c.id, u.id, u.id
  from auth.users u
  join public.customers c
    on emilock_private.normalize_indian_mobile(c.phone) <> ''
   and emilock_private.normalize_indian_mobile(c.phone) = emilock_private.normalize_indian_mobile(u.phone)
  where u.id = auth.uid()
    and u.phone_confirmed_at is not null
    and not exists (
      select 1 from emilock_private.customer_accounts a
      where a.shop = c.shop and (a.customer = c.id or a.account = u.id)
    )
  on conflict do nothing;
end $$;

-- 2. Authenticated customer redeems a single-use customer_link QR session (phone OR email identity checked!)
create or replace function emilock_private.redeem_customer_qr_link(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code text := trim(coalesce(p_code, ''));
  v_hash text;
  rec emilock_private.enrollment_qr_sessions%rowtype;
  u_rec record;
  cust_rec public.customers%rowtype;
  v_phone_match boolean := false;
  v_email_match boolean := false;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if exists (select 1 from public.members where actor = auth.uid()) then
    raise exception 'Staff accounts cannot link as customers' using errcode = '42501';
  end if;
  if v_code !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid QR invitation format' using errcode = '22023';
  end if;

  select id, email, email_confirmed_at, phone, phone_confirmed_at
  into u_rec
  from auth.users
  where id = auth.uid();

  if not found or (u_rec.email_confirmed_at is null and u_rec.phone_confirmed_at is null) then
    raise exception 'Verified phone number or email required' using errcode = '42501';
  end if;

  v_hash := encode(pg_catalog.sha256(convert_to(v_code, 'UTF8')), 'hex');

  select * into rec
  from emilock_private.enrollment_qr_sessions
  where code_sha256 = v_hash
  for update;

  if not found then
    raise exception 'Invitation not found' using errcode = '42501';
  end if;
  if rec.qr_kind <> 'customer_link' then
    raise exception 'Wrong QR type for customer account linking' using errcode = '22023';
  end if;
  if rec.status = 'revoked' then
    raise exception 'Invitation has been revoked' using errcode = '22023';
  end if;
  if rec.status = 'consumed' then
    raise exception 'Invitation was already used' using errcode = '23505';
  end if;
  if rec.expires_at <= now() then
    update emilock_private.enrollment_qr_sessions set status = 'expired' where id = rec.id;
    raise exception 'Invitation has expired' using errcode = '22023';
  end if;

  select * into cust_rec
  from public.customers
  where shop = rec.shop and id = rec.customer;

  v_phone_match := u_rec.phone_confirmed_at is not null
    and emilock_private.normalize_indian_mobile(u_rec.phone) <> ''
    and emilock_private.normalize_indian_mobile(u_rec.phone) = emilock_private.normalize_indian_mobile(cust_rec.phone);

  v_email_match := u_rec.email_confirmed_at is not null
    and u_rec.email is not null
    and cust_rec.email is not null
    and lower(trim(u_rec.email)) = lower(trim(cust_rec.email));

  if not v_phone_match and not v_email_match then
    raise exception 'Signed-in identity does not match the intended customer' using errcode = '42501';
  end if;

  if exists (
    select 1 from emilock_private.customer_accounts ca
    where ca.shop = rec.shop
      and (ca.customer = rec.customer or ca.account = auth.uid())
      and not (ca.customer = rec.customer and ca.account = auth.uid())
  ) then
    raise exception 'Customer or account is already linked differently' using errcode = '23505';
  end if;

  insert into emilock_private.customer_accounts(shop, customer, account, linked_by)
  values (rec.shop, rec.customer, auth.uid(), auth.uid())
  on conflict (shop, customer) do nothing;

  update emilock_private.enrollment_qr_sessions
  set status = 'consumed', consumed_at = now()
  where id = rec.id;

  perform emilock_private.write_compliance_audit(
    rec.shop, rec.loan, 'customer', 'qr_session.redeemed_by_customer', 'issued', 'consumed',
    jsonb_build_object(
      'session_id', rec.id,
      'verified_via', case when v_phone_match then 'phone_otp' else 'email' end
    )
  );

  return jsonb_build_object(
    'agreement_id', rec.loan,
    'customer_id', rec.customer,
    'verified_via', case when v_phone_match then 'phone_otp' else 'email' end,
    'linked', true,
    'management_verified', false
  );
end $$;

create or replace function public.redeem_customer_qr_link(p_code text)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.redeem_customer_qr_link(p_code);
$$;

revoke execute on function
  emilock_private.redeem_customer_qr_link(text),
  public.redeem_customer_qr_link(text)
  from public, anon;

grant execute on function
  emilock_private.redeem_customer_qr_link(text),
  public.redeem_customer_qr_link(text)
  to authenticated;

-- 3. Update customer read/write RPCs to allow verified phone OR verified email
create or replace function emilock_private.customer_statement() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'customer', c.name, 'shop', s.name, 'device', d.model, 'price', a.price, 'deposit', a.deposit,
    'as_of', (now() at time zone 'Asia/Kolkata')::date,
    'schedule', coalesce((select jsonb_agg(jsonb_build_object('day', i.due, 'amount', i.amount) order by i.seq)
      from public.installments i where i.shop = a.shop and i.loan = a.id), '[]'),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('reference', e.ref, 'amount', e.amount,
      'day', (e.posted at time zone 'Asia/Kolkata')::date) order by e.posted desc)
      from public.entries e where e.shop = a.shop and e.loan = a.id), '[]'),
    'on_hold', exists(select 1 from public.cases x where x.shop = a.shop and x.loan = a.id and x.resolution is null)
  ) order by a.accepted_at desc), '[]')
  from emilock_private.customer_accounts ca
  join auth.users u on u.id = ca.account and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
  join public.customers c on c.shop = ca.shop and c.id = ca.customer
  join public.shops s on s.id = ca.shop
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  where ca.account = auth.uid()
$$;

create or replace function emilock_private.customer_document(p_agreement uuid, p_reference text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'issued_at', f.issued_at, 'agreement', a.id,
    'record', case when p_reference is null then
      (f.payload - 'agreement') || jsonb_build_object('agreement',
        (f.payload->'agreement') - array['actor', 'shop', 'customer', 'device'])
    else (f.payload - 'entry') || jsonb_build_object('entry',
        (f.payload->'entry') - array['actor', 'shop'])
    end)
  from emilock_private.customer_accounts ca
  join auth.users u on u.id = ca.account and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  left join public.entries e on p_reference is not null and e.shop = a.shop and e.loan = a.id and e.ref = p_reference
  join public.financial_documents f on f.shop = a.shop and (
    (p_reference is null and f.kind = 'agreement' and f.source_id = a.id)
    or (p_reference is not null and f.kind in ('receipt', 'reversal') and f.source_id = e.id)
  )
  where ca.account = auth.uid() and a.id = p_agreement
$$;

create or replace function emilock_private.customer_device_policy()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'agreement_id', a.id,
    'device_model', d.model,
    'shop_name', s.name,
    'gro', jsonb_build_object('name', s.gro_name, 'email', s.gro_email, 'phone', s.gro_phone),
    'upi_vpa', s.upi_vpa,
    'balance', snap.balance,
    'dpd', snap.dpd,
    'on_hold', snap.on_hold,
    'policy_tier', snap.active_tier,
    'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
    'policy_version', 'RBI-2026-v1',
    'emergency_numbers', jsonb_build_array('112', '100', '108'),
    'keep_incoming_calls_sms', true,
    'pending_command', (
      select jsonb_build_object(
        'id', cmd.id,
        'action', cmd.action,
        'sla_due_at', cmd.sla_due_at,
        'requested_at', cmd.requested_at
      )
      from public.device_control_commands cmd
      where cmd.shop = a.shop and cmd.loan = a.id and cmd.status = 'pending'
      order by cmd.seq desc
      limit 1
    ),
    'dpc_status', (
      select jsonb_build_object(
        'enrollment_mode', st.enrollment_mode,
        'applied_tier', st.applied_tier,
        'last_checkin_at', st.last_checkin_at
      )
      from public.device_management_status st
      where st.shop = a.shop and st.loan = a.id
    ),
    'recent_notices', coalesce((
      select jsonb_agg(jsonb_build_object(
        'notice_type', n.notice_type,
        'sent_at', n.sent_at
      ) order by n.sent_at desc)
      from (
        select * from public.device_control_notices n2
        where n2.shop = a.shop and n2.loan = a.id
        order by n2.sent_at desc
        limit 5
      ) n
    ), '[]')
  ) order by a.accepted_at desc), '[]')
  from emilock_private.customer_accounts ca
  join auth.users u on u.id = ca.account and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  join public.shops s on s.id = a.shop
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where ca.account = auth.uid();
$$;

create or replace function emilock_private.report_device_dpc_status(
  p_agreement uuid,
  p_enrollment_mode text,
  p_applied_tier text,
  p_app_version text,
  p_completed_command uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target_shop uuid;
  target_device uuid;
begin
  if p_enrollment_mode not in ('unmanaged', 'device_owner_dpc', 'released')
     or p_applied_tier not in ('unrestricted', 'partial', 'full', 'released')
     or coalesce(length(trim(p_app_version)), 0) not between 1 and 40
  then raise exception 'Invalid device status' using errcode = '22023'; end if;

  select a.shop, a.device into target_shop, target_device
  from emilock_private.customer_accounts ca
  join auth.users u on u.id = ca.account and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  where ca.account = auth.uid() and a.id = p_agreement;
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  insert into public.device_management_status(
    device, shop, loan, enrollment_mode, applied_tier, emergency_allowed, incoming_calls_allowed, app_version, last_checkin_at
  )
  values (
    target_device, target_shop, p_agreement, p_enrollment_mode, p_applied_tier, true, true, trim(p_app_version), now()
  )
  on conflict (device) do update set
    enrollment_mode = excluded.enrollment_mode,
    applied_tier = excluded.applied_tier,
    app_version = excluded.app_version,
    last_checkin_at = now();
end $$;

create or replace function emilock_private.customer_open_dispute(p_agreement uuid, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  target_shop uuid;
  case_id uuid;
begin
  if coalesce(length(trim(p_reason)), 0) not between 5 and 2000 then
    raise exception 'Please describe the issue (5–2000 characters)' using errcode = '22023';
  end if;
  select a.shop into target_shop
  from emilock_private.customer_accounts ca
  join auth.users u on u.id = ca.account and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  where ca.account = auth.uid() and a.id = p_agreement;
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  perform set_config('emilock.customer_dispute', '1', true);
  insert into public.cases(shop, loan, reason)
  values (target_shop, p_agreement, trim(p_reason))
  returning id into case_id;
  perform set_config('emilock.customer_dispute', '', true);

  perform emilock_private.write_compliance_audit(
    target_shop, p_agreement, 'customer', 'dispute.opened', null, 'UNLOCK_PENDING',
    jsonb_build_object('case_id', case_id)
  );
  return case_id;
end $$;

create or replace function emilock_private.verify_device_caller(p_agreement uuid, p_enrollment_token text default null)
returns table(shop uuid, device uuid) language sql stable security definer set search_path = '' as $$
  select a.shop, a.device
  from public.agreements a
  where a.id = p_agreement and (
    exists (
      select 1 from emilock_private.customer_accounts ca
      join auth.users u on u.id = ca.account and (u.email_confirmed_at is not null or u.phone_confirmed_at is not null)
      where ca.account = auth.uid() and ca.shop = a.shop and ca.customer = a.customer
    )
    or (
      nullif(trim(coalesce(p_enrollment_token, '')), '') is not null
      and exists (
        select 1 from emilock_private.device_enrollment_tokens t
        where t.shop = a.shop and t.loan = a.id
          and t.expires_at > now()
          and t.token_sha256 = encode(pg_catalog.sha256(convert_to(trim(p_enrollment_token), 'UTF8')), 'hex')
      )
    )
  );
$$;
