-- Migration #16: Persisted enrollment metadata, shop provisioning defaults,
-- anonymous token-authenticated DPC sync grants, and read-only borrower status RPC.
-- Preserves all RBI-2026 compliance guards, AAL2 staff MFA, and *_tail PII masking.

-- 1. Shop-level Android Enterprise provisioning defaults (validated HTTPS + 43-char checksum)
alter table public.shops
  add column if not exists apk_download_url text not null default '',
  add column if not exists apk_sha256 text not null default '',
  add column if not exists api_base_url text not null default '';

alter table public.shops drop constraint if exists shops_apk_download_url_chk;
alter table public.shops add constraint shops_apk_download_url_chk
  check (apk_download_url = '' or apk_download_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/.+');

alter table public.shops drop constraint if exists shops_apk_sha256_chk;
alter table public.shops add constraint shops_apk_sha256_chk
  check (apk_sha256 = '' or apk_sha256 ~ '^[A-Za-z0-9_-]{43}$');

alter table public.shops drop constraint if exists shops_api_base_url_chk;
alter table public.shops add constraint shops_api_base_url_chk
  check (api_base_url = '' or api_base_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/?$');

create or replace function emilock_private.update_shop_provisioning(
  p_shop uuid,
  p_apk_download_url text,
  p_apk_sha256 text,
  p_api_base_url text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_apk text := trim(coalesce(p_apk_download_url, ''));
  v_sha text := trim(coalesce(p_apk_sha256, ''));
  v_api text := rtrim(trim(coalesce(p_api_base_url, '')), '/');
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if (v_apk <> '' and v_apk !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/.+')
     or (v_sha <> '' and v_sha !~ '^[A-Za-z0-9_-]{43}$')
     or (v_api <> '' and v_api !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?$') then
    raise exception 'Provide valid HTTPS URLs and a 43-character URL-safe Base64 SHA-256 checksum' using errcode = '22023';
  end if;

  update public.shops
  set apk_download_url = v_apk,
      apk_sha256 = v_sha,
      api_base_url = v_api
  where id = p_shop;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'shop.provisioning_updated', null, null,
    jsonb_build_object('has_apk_url', v_apk <> '', 'has_checksum', v_sha <> '', 'has_api_base', v_api <> '')
  );
end $$;

create or replace function public.update_shop_provisioning(
  p_shop uuid,
  p_apk_download_url text,
  p_apk_sha256 text,
  p_api_base_url text
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.update_shop_provisioning(p_shop, p_apk_download_url, p_apk_sha256, p_api_base_url);
$$;

-- 2. Persist enrollment reference & token metadata on agreements (never raw token!)
alter table public.agreements
  add column if not exists enrollment_reference text check (enrollment_reference is null or length(trim(enrollment_reference)) between 4 and 80),
  add column if not exists enrollment_token_issued_at timestamptz,
  add column if not exists enrollment_token_expires_at timestamptz;

create unique index if not exists agreements_shop_enrollment_ref_uniq
  on public.agreements(shop, enrollment_reference) where enrollment_reference is not null;

update public.agreements
set enrollment_reference = 'ENROLL-' || upper(left(id::text, 8))
where enrollment_reference is null;

-- Keep issue_device_enrollment_token updating agreement metadata too
create or replace function emilock_private.issue_device_enrollment_token(p_shop uuid, p_loan uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_device uuid;
  v_raw text;
  v_hash text;
  v_exp timestamptz := now() + interval '7 days';
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select device into v_device from public.agreements where shop = p_shop and id = p_loan;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  v_raw := encode(pg_catalog.sha256(convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8')), 'hex');
  v_hash := encode(pg_catalog.sha256(convert_to(v_raw, 'UTF8')), 'hex');

  insert into emilock_private.device_enrollment_tokens(shop, loan, device, token_sha256, expires_at, created_by)
  values (p_shop, p_loan, v_device, v_hash, v_exp, auth.uid())
  on conflict (loan) do update set
    token_sha256 = excluded.token_sha256,
    expires_at = excluded.expires_at,
    created_by = auth.uid(),
    created_at = now();

  update public.agreements
  set enrollment_token_issued_at = now(),
      enrollment_token_expires_at = v_exp,
      enrollment_reference = coalesce(enrollment_reference, 'ENROLL-' || upper(left(id::text, 8))),
      enrollment_status = case when enrollment_status = 'pending_scan' then 'qr_generated' else enrollment_status end
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'enrollment.token_issued', null, null,
    jsonb_build_object('expires_at', v_exp)
  );
  return v_raw;
end $$;

-- 3. Optional persisted enrollment_reference parameter on complete_new_sale (replace 28-arg overload cleanly)
drop function if exists public.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean);
drop function if exists emilock_private.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean);

create or replace function emilock_private.complete_new_sale(
  p_shop uuid,
  p_customer_id uuid,
  p_customer_mode text,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_customer_address text,
  p_customer_notes text,
  p_device_source text,
  p_device_id uuid,
  p_brand text,
  p_model text,
  p_serial text,
  p_imei1 text,
  p_imei2 text,
  p_branch text,
  p_imei_override_reason text,
  p_price bigint,
  p_deposit bigint,
  p_fee bigint,
  p_bps int,
  p_months int,
  p_method text,
  p_first_due date,
  p_signer text,
  p_enrollment_status text,
  p_enrollment_note text,
  p_issue_token boolean default false,
  p_enrollment_reference text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text;
  v_customer_id uuid;
  v_customer_name text;
  v_device_id uuid;
  v_device_source text := coalesce(p_device_source, 'inventory');
  v_serial text := nullif(upper(trim(coalesce(p_serial, ''))), '');
  v_imei1 text := nullif(trim(coalesce(p_imei1, '')), '');
  v_imei2 text := nullif(trim(coalesce(p_imei2, '')), '');
  v_agreement_id uuid;
  v_enroll_status text := coalesce(nullif(trim(coalesce(p_enrollment_status, '')), ''), 'pending_scan');
  v_enroll_note text := nullif(trim(coalesce(p_enrollment_note, '')), '');
  v_enroll_ref text := nullif(trim(coalesce(p_enrollment_reference, '')), '');
  v_override text := nullif(trim(coalesce(p_imei_override_reason, '')), '');
  v_raw_token text := null;
  v_token_hash text;
  v_token_exp timestamptz := null;
  existing_dev public.devices%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members m join public.shops s on s.id = m.shop
    where m.shop = p_shop and m.actor = auth.uid() and m.role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if v_enroll_status not in (
    'pending_scan', 'qr_generated', 'device_enrolled', 'verified', 'failed_or_skipped_with_reason'
  ) then raise exception 'Invalid enrollment status' using errcode = '22023'; end if;

  if v_enroll_status = 'failed_or_skipped_with_reason' and coalesce(length(v_enroll_note), 0) < 3 then
    raise exception 'Provide a reason when skipping or failing device enrollment' using errcode = '22023';
  end if;

  if v_enroll_ref is not null and length(v_enroll_ref) not between 4 and 80 then
    raise exception 'Invalid enrollment reference' using errcode = '22023';
  end if;

  -- Step A: Phone-first customer resolution (NO email/password/auth.users required!)
  if p_customer_mode in ('existing', 'update_profile') and p_customer_id is not null then
    select id, name into v_customer_id, v_customer_name
    from public.customers where shop = p_shop and id = p_customer_id;
    if not found then raise exception 'Selected customer unavailable' using errcode = '42501'; end if;
    if p_customer_mode = 'update_profile' then
      update public.customers
      set email = nullif(trim(coalesce(p_customer_email, '')), ''),
          address = nullif(trim(coalesce(p_customer_address, '')), ''),
          notes = nullif(trim(coalesce(p_customer_notes, '')), '')
      where shop = p_shop and id = v_customer_id;
    end if;
  else
    v_phone := emilock_private.normalize_indian_phone(p_customer_phone);
    if v_phone is null or coalesce(length(trim(p_customer_name)), 0) not between 1 and 120 then
      raise exception 'Enter a valid customer name and 10-digit mobile number' using errcode = '22023';
    end if;
    insert into public.customers(shop, name, phone, email, address, notes)
    values (
      p_shop,
      trim(p_customer_name),
      v_phone,
      nullif(trim(coalesce(p_customer_email, '')), ''),
      nullif(trim(coalesce(p_customer_address, '')), ''),
      nullif(trim(coalesce(p_customer_notes, '')), '')
    )
    on conflict (shop, phone) do nothing
    returning id, name into v_customer_id, v_customer_name;

    if v_customer_id is null then
      raise exception 'A customer with this mobile number already exists. Use Returning Customer Lookup.' using errcode = '23505';
    end if;
  end if;

  -- Step B: Existing inventory device OR ad_hoc_sale auto-create / unsold attach
  if v_device_source = 'inventory' and p_device_id is not null then
    select * into existing_dev from public.devices where shop = p_shop and id = p_device_id;
    if not found or existing_dev.sold then
      raise exception 'Selected inventory device is unavailable or already sold' using errcode = '23505';
    end if;
    v_device_id := existing_dev.id;
  else
    v_device_source := 'ad_hoc_sale';
    if not exists (
      select 1 from public.shops where id = p_shop and p_branch = any(branches)
    ) then raise exception 'Select a valid shop branch' using errcode = '22023'; end if;
    if coalesce(length(trim(p_model)), 0) not between 1 and 120
       or v_serial is null or v_serial !~ '^[A-Z0-9-]{5,50}$'
       or (v_imei1 is not null and v_imei1 !~ '^[0-9]{15}$')
       or (v_imei2 is not null and v_imei2 !~ '^[0-9]{15}$')
       or (v_imei1 is not null and v_imei2 is not null and v_imei1 = v_imei2)
    then raise exception 'Invalid device model, serial, or IMEI format' using errcode = '22023'; end if;

    select * into existing_dev
    from public.devices d
    where d.shop = p_shop and (
      upper(d.serial) = v_serial
      or (v_imei1 is not null and (d.imei1 = v_imei1 or d.imei2 = v_imei1))
      or (v_imei2 is not null and (d.imei1 = v_imei2 or d.imei2 = v_imei2))
    )
    limit 1;

    if found then
      if existing_dev.sold or exists (
        select 1 from public.agreements a where a.shop = p_shop and a.device = existing_dev.id
      ) then
        raise exception 'Duplicate active IMEI or serial already attached to a sold agreement' using errcode = '23505';
      end if;
      v_device_id := existing_dev.id;
      v_device_source := 'inventory';
    else
      insert into public.devices(shop, brand, model, serial, imei1, imei2, branch, source)
      values (
        p_shop,
        nullif(trim(coalesce(p_brand, '')), ''),
        trim(p_model),
        v_serial,
        v_imei1,
        v_imei2,
        p_branch,
        'ad_hoc_sale'
      )
      returning id into v_device_id;
    end if;
  end if;

  if trim(coalesce(p_signer, '')) <> v_customer_name then
    raise exception 'Enter the customer''s full name exactly as shown to record acceptance' using errcode = '22023';
  end if;

  if v_enroll_ref is null then
    v_enroll_ref := 'ENROLL-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  end if;

  insert into public.agreements(
    shop, customer, device, price, deposit, fee, bps, months, method, first_due, signer,
    enrollment_status, enrollment_note, enrollment_reference, imei_override_reason
  )
  values (
    p_shop, v_customer_id, v_device_id, p_price, p_deposit, p_fee, p_bps, p_months,
    p_method, p_first_due, v_customer_name, v_enroll_status, v_enroll_note, v_enroll_ref, v_override
  )
  returning id into v_agreement_id;

  if p_issue_token then
    v_raw_token := encode(pg_catalog.sha256(convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8')), 'hex');
    v_token_hash := encode(pg_catalog.sha256(convert_to(v_raw_token, 'UTF8')), 'hex');
    v_token_exp := now() + interval '7 days';
    insert into emilock_private.device_enrollment_tokens(shop, loan, device, token_sha256, expires_at, created_by)
    values (p_shop, v_agreement_id, v_device_id, v_token_hash, v_token_exp, auth.uid())
    on conflict (loan) do update set
      token_sha256 = excluded.token_sha256,
      expires_at = excluded.expires_at,
      created_by = auth.uid(),
      created_at = now();

    update public.agreements
    set enrollment_token_issued_at = now(),
        enrollment_token_expires_at = v_token_exp
    where shop = p_shop and id = v_agreement_id;
  end if;

  perform emilock_private.write_compliance_audit(
    p_shop, v_agreement_id, 'owner', 'sale.completed_wizard', null, v_enroll_status,
    jsonb_build_object(
      'device_source', v_device_source,
      'customer_mode', p_customer_mode,
      'enrollment_reference', v_enroll_ref,
      'token_issued', p_issue_token,
      'imei_override', v_override is not null,
      'imei_override_reason', v_override,
      'enrollment_note', v_enroll_note
    )
  );

  return jsonb_build_object(
    'agreement_id', v_agreement_id,
    'customer_id', v_customer_id,
    'device_id', v_device_id,
    'device_source', v_device_source,
    'enrollment_status', v_enroll_status,
    'enrollment_reference', v_enroll_ref,
    'enrollment_token', v_raw_token,
    'enrollment_token_expires_at', v_token_exp
  );
end $$;

create or replace function public.complete_new_sale(
  p_shop uuid,
  p_customer_id uuid,
  p_customer_mode text,
  p_customer_name text,
  p_customer_phone text,
  p_customer_email text,
  p_customer_address text,
  p_customer_notes text,
  p_device_source text,
  p_device_id uuid,
  p_brand text,
  p_model text,
  p_serial text,
  p_imei1 text,
  p_imei2 text,
  p_branch text,
  p_imei_override_reason text,
  p_price bigint,
  p_deposit bigint,
  p_fee bigint,
  p_bps int,
  p_months int,
  p_method text,
  p_first_due date,
  p_signer text,
  p_enrollment_status text,
  p_enrollment_note text,
  p_issue_token boolean default false,
  p_enrollment_reference text default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.complete_new_sale(
    p_shop, p_customer_id, p_customer_mode, p_customer_name, p_customer_phone,
    p_customer_email, p_customer_address, p_customer_notes, p_device_source,
    p_device_id, p_brand, p_model, p_serial, p_imei1, p_imei2, p_branch,
    p_imei_override_reason, p_price, p_deposit, p_fee, p_bps, p_months,
    p_method, p_first_due, p_signer, p_enrollment_status, p_enrollment_note,
    p_issue_token, p_enrollment_reference
  );
$$;

-- 4. Update retail_snapshot to include provisioning metadata & active token flag (never raw token)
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
      where a.shop = p_shop order by a.accepted_at desc
    ) x), '[]'),
    'plan', coalesce((select jsonb_agg(x) from (
      select loan, seq, due as day, amount from public.installments where shop = p_shop order by seq
    ) x), '[]'),
    'payments', coalesce((select jsonb_agg(x) from (
      select e.*, (e.posted at time zone 'Asia/Kolkata')::date as day
      from public.entries e where shop = p_shop order by posted desc
    ) x), '[]'),
    'cases', coalesce((select jsonb_agg(x) from (
      select * from public.cases where shop = p_shop order by opened desc
    ) x), '[]')
  );
end $$;

-- 5. Token-authenticated read-only borrower/device status RPC (works with customer JWT OR valid enrollment_token)
create or replace function emilock_private.borrower_status_by_token(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller record;
  res jsonb;
begin
  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  select jsonb_build_object(
    'agreement_id', a.id,
    'enrollment_reference', a.enrollment_reference,
    'enrollment_status', a.enrollment_status,
    'shop_name', s.name,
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
  join public.shops s on s.id = a.shop
  join public.customers c on c.shop = a.shop and c.id = a.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where a.shop = caller.shop and a.id = p_agreement;

  return res;
end $$;

create or replace function public.borrower_status_by_token(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.borrower_status_by_token(p_agreement, p_enrollment_token);
$$;

-- 6. Grants: allow anon USAGE on emilock_private ONLY for token-gated security-invoker wrappers
-- (all tables inside emilock_private remain fully revoked from anon & authenticated).
grant usage on schema emilock_private to anon;

revoke execute on function
  emilock_private.update_shop_provisioning(uuid, text, text, text),
  public.update_shop_provisioning(uuid, text, text, text),
  emilock_private.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean, text),
  public.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean, text),
  emilock_private.borrower_status_by_token(uuid, text),
  public.borrower_status_by_token(uuid, text)
  from public, anon, authenticated;

grant execute on function
  emilock_private.update_shop_provisioning(uuid, text, text, text),
  public.update_shop_provisioning(uuid, text, text, text),
  emilock_private.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean, text),
  public.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean, text),
  public.retail_snapshot(uuid)
  to authenticated;

grant execute on function
  emilock_private.device_poll_commands(uuid, text),
  public.device_poll_commands(uuid, text),
  emilock_private.device_ack_command(uuid, uuid, text, text, text),
  public.device_ack_command(uuid, uuid, text, text, text),
  emilock_private.device_send_heartbeat(uuid, text, text, int, text, text),
  public.device_send_heartbeat(uuid, text, text, int, text, text),
  emilock_private.borrower_status_by_token(uuid, text),
  public.borrower_status_by_token(uuid, text)
  to anon, authenticated;
