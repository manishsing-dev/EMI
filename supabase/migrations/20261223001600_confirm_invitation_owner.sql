-- Replace only the existing private implementation, retaining its grants.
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
  v_linked_match boolean := false;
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

  if not found or not exists (
    select 1 from public.agreements a
    where a.id = rec.loan and a.shop = rec.shop and a.customer = rec.customer
  ) then
    raise exception 'Agreement unavailable' using errcode = '42501';
  end if;

  v_phone_match := u_rec.phone_confirmed_at is not null
    and emilock_private.normalize_indian_mobile(u_rec.phone) <> ''
    and emilock_private.normalize_indian_mobile(u_rec.phone) = emilock_private.normalize_indian_mobile(cust_rec.phone);

  v_email_match := u_rec.email_confirmed_at is not null
    and u_rec.email is not null
    and cust_rec.email is not null
    and lower(trim(u_rec.email)) = lower(trim(cust_rec.email));

  -- An owner-issued email invite can be claimed for a phone-only sale.
  -- Only recognize an existing verified account that already owns this statement.
  -- Never create a new account mapping from the QR alone.
  if nullif(trim(cust_rec.email), '') is null and u_rec.email_confirmed_at is not null
     and nullif(trim(u_rec.email), '') is not null then
    perform 1 from emilock_private.customer_accounts ca
      where ca.shop = rec.shop and ca.customer = rec.customer and ca.account = auth.uid()
      for update;
    v_linked_match := found;
  end if;

  if v_phone_match is not true and v_email_match is not true and not v_linked_match then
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

  -- A competing invitation can win the insert after the initial conflict check.
  perform 1 from emilock_private.customer_accounts ca
    where ca.shop = rec.shop and ca.customer = rec.customer and ca.account = auth.uid()
    for update;
  if not found then
    raise exception 'Customer or account is already linked differently' using errcode = '23505';
  end if;

  update emilock_private.enrollment_qr_sessions
  set status = 'consumed', consumed_at = now()
  where id = rec.id;

  perform emilock_private.write_compliance_audit(
    rec.shop, rec.loan, 'customer', 'qr_session.redeemed_by_customer', 'issued', 'consumed',
    jsonb_build_object(
      'session_id', rec.id,
      'verified_via', case when v_phone_match then 'phone_otp' when v_linked_match then 'linked_account' else 'email' end
    )
  );

  return jsonb_build_object(
    'agreement_id', rec.loan,
    'customer_id', rec.customer,
    'verified_via', case when v_phone_match then 'phone_otp' when v_linked_match then 'linked_account' else 'email' end,
    'linked', true,
    'management_verified', false
  );
end $$;
