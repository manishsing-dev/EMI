-- Inventory-independent atomic New Sale flow, returning customer lookup,
-- duplicate IMEI/serial pre-checks, and explicit enrollment state tracking.

-- 1. Extend customers with optional profile details (raw phone stays SELECT-revoked!)
alter table public.customers
  add column if not exists email text check (email is null or length(trim(email)) <= 160),
  add column if not exists address text check (address is null or length(trim(address)) <= 400),
  add column if not exists notes text check (notes is null or length(trim(notes)) <= 500);

grant select(email, address, notes) on public.customers to authenticated;

-- 2. Track whether a device came from pre-existing inventory or ad-hoc sale capture
alter table public.devices
  add column if not exists source text not null default 'inventory'
    check (source in ('inventory', 'ad_hoc_sale'));
grant select(source) on public.devices to authenticated;

-- 3. Track explicit enrollment workflow state & IMEI checksum override on agreements
alter table public.agreements
  add column if not exists enrollment_status text not null default 'pending_scan'
    check (enrollment_status in (
      'pending_scan',
      'qr_generated',
      'device_enrolled',
      'verified',
      'failed_or_skipped_with_reason'
    )),
  add column if not exists enrollment_note text check (enrollment_note is null or length(trim(enrollment_note)) <= 500),
  add column if not exists imei_override_reason text check (imei_override_reason is null or length(trim(imei_override_reason)) <= 500);

-- 4. Phone normalization helper (strips +91 / 0091 / leading 0 / separators -> 10 digits)
create or replace function emilock_private.normalize_indian_phone(p_raw text)
returns text language plpgsql immutable set search_path = '' as $$
declare
  digits text := regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g');
begin
  if length(digits) = 12 and left(digits, 2) = '91' then
    digits := right(digits, 10);
  elsif length(digits) = 13 and left(digits, 3) = '091' then
    digits := right(digits, 10);
  elsif length(digits) = 14 and left(digits, 4) = '0091' then
    digits := right(digits, 10);
  elsif length(digits) = 11 and left(digits, 1) = '0' then
    digits := right(digits, 10);
  end if;
  if digits ~ '^[0-9]{10}$' then
    return digits;
  end if;
  return null;
end $$;

-- 5. Returning customer lookup by normalized mobile (owner + AAL2, masked tail only)
create or replace function emilock_private.lookup_customer_by_phone(p_shop uuid, p_phone text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  normalized text := emilock_private.normalize_indian_phone(p_phone);
  c public.customers%rowtype;
  total_loans int;
  active_loans int;
  last_date date;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if normalized is null then
    return jsonb_build_object('found', false, 'invalid', true);
  end if;

  select * into c from public.customers where shop = p_shop and phone = normalized;
  if not found then
    return jsonb_build_object('found', false, 'phone_tail', right(normalized, 4));
  end if;

  select
    count(*)::int,
    count(*) filter (where snap.balance > 0)::int,
    max((a.accepted_at at time zone 'Asia/Kolkata')::date)
  into total_loans, active_loans, last_date
  from public.agreements a
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where a.shop = p_shop and a.customer = c.id;

  return jsonb_build_object(
    'found', true,
    'id', c.id,
    'name', c.name,
    'phone_tail', c.phone_tail,
    'email', c.email,
    'address', c.address,
    'notes', c.notes,
    'total_loans', coalesce(total_loans, 0),
    'active_loans', coalesce(active_loans, 0),
    'last_agreement_date', last_date
  );
end $$;

create or replace function public.lookup_customer_by_phone(p_shop uuid, p_phone text)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.lookup_customer_by_phone(p_shop, p_phone);
$$;

-- 6. Pre-check IMEI/Serial collisions before activating an ad-hoc sale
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
    select 1 from public.agreements a where a.shop = p_shop and a.device = existing.id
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

create or replace function public.check_device_identifiers(
  p_shop uuid,
  p_serial text,
  p_imei1 text default null,
  p_imei2 text default null
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.check_device_identifiers(p_shop, p_serial, p_imei1, p_imei2);
$$;

-- 7. Atomic New Sale transaction (inventory OR ad_hoc_sale, returning OR new customer, enrollment state)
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
  p_issue_token boolean default false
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
  v_override text := nullif(trim(coalesce(p_imei_override_reason, '')), '');
  v_raw_token text := null;
  v_token_hash text;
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

  -- Step A: Resolve or create customer safely (never silently overwrite historical agreements!)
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

  -- Step B: Resolve existing inventory device OR auto-create ad-hoc sold device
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

    -- Check for existing serial/IMEI collision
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
      -- Attach seamlessly to the existing unsold inventory item instead of duplicating!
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

  -- Step C: Require exact typed signer match against resolved customer name
  if trim(coalesce(p_signer, '')) <> v_customer_name then
    raise exception 'Enter the customer''s full name exactly as shown to record acceptance' using errcode = '22023';
  end if;

  -- Step D: Insert agreement (triggers activate -> installments & zz_issue_agreement -> KFS SHA-256)
  insert into public.agreements(
    shop, customer, device, price, deposit, fee, bps, months, method, first_due, signer,
    enrollment_status, enrollment_note, imei_override_reason
  )
  values (
    p_shop, v_customer_id, v_device_id, p_price, p_deposit, p_fee, p_bps, p_months,
    p_method, p_first_due, v_customer_name, v_enroll_status, v_enroll_note, v_override
  )
  returning id into v_agreement_id;

  -- Step E: Optional one-time enrollment token for QR provisioning
  if p_issue_token then
    v_raw_token := encode(convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text, 'UTF8'), 'hex');
    v_token_hash := encode(pg_catalog.sha256(convert_to(v_raw_token, 'UTF8')), 'hex');
    insert into emilock_private.device_enrollment_tokens(shop, loan, device, token_sha256, expires_at, created_by)
    values (p_shop, v_agreement_id, v_device_id, v_token_hash, now() + interval '7 days', auth.uid())
    on conflict (loan) do update set
      token_sha256 = excluded.token_sha256,
      expires_at = excluded.expires_at,
      created_by = auth.uid(),
      created_at = now();
  end if;

  perform emilock_private.write_compliance_audit(
    p_shop, v_agreement_id, 'owner', 'sale.completed_wizard', null, v_enroll_status,
    jsonb_build_object(
      'device_source', v_device_source,
      'customer_mode', p_customer_mode,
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
    'enrollment_token', v_raw_token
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
  p_issue_token boolean default false
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.complete_new_sale(
    p_shop, p_customer_id, p_customer_mode, p_customer_name, p_customer_phone,
    p_customer_email, p_customer_address, p_customer_notes, p_device_source,
    p_device_id, p_brand, p_model, p_serial, p_imei1, p_imei2, p_branch,
    p_imei_override_reason, p_price, p_deposit, p_fee, p_bps, p_months,
    p_method, p_first_due, p_signer, p_enrollment_status, p_enrollment_note,
    p_issue_token
  );
$$;

-- 8. Update/retry enrollment status after sale creation
create or replace function emilock_private.update_agreement_enrollment_status(
  p_shop uuid,
  p_loan uuid,
  p_status text,
  p_note text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  prev_status text;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_status not in (
    'pending_scan', 'qr_generated', 'device_enrolled', 'verified', 'failed_or_skipped_with_reason'
  ) then raise exception 'Invalid enrollment status' using errcode = '22023'; end if;
  if p_status = 'failed_or_skipped_with_reason' and coalesce(length(trim(coalesce(p_note, ''))), 0) < 3 then
    raise exception 'Provide a reason for skipped or failed enrollment' using errcode = '22023';
  end if;

  select enrollment_status into prev_status from public.agreements where shop = p_shop and id = p_loan;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  update public.agreements
  set enrollment_status = p_status,
      enrollment_note = nullif(trim(coalesce(p_note, '')), '')
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'enrollment.status_updated', prev_status, p_status,
    jsonb_build_object('note', nullif(trim(coalesce(p_note, '')), ''))
  );
end $$;

create or replace function public.update_agreement_enrollment_status(
  p_shop uuid,
  p_loan uuid,
  p_status text,
  p_note text default null
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.update_agreement_enrollment_status(p_shop, p_loan, p_status, p_note);
$$;

revoke execute on function
  emilock_private.normalize_indian_phone(text),
  emilock_private.lookup_customer_by_phone(uuid, text),
  public.lookup_customer_by_phone(uuid, text),
  emilock_private.check_device_identifiers(uuid, text, text, text),
  public.check_device_identifiers(uuid, text, text, text),
  emilock_private.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean),
  public.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean),
  emilock_private.update_agreement_enrollment_status(uuid, uuid, text, text),
  public.update_agreement_enrollment_status(uuid, uuid, text, text)
  from public, anon, authenticated;

grant execute on function
  emilock_private.lookup_customer_by_phone(uuid, text),
  public.lookup_customer_by_phone(uuid, text),
  emilock_private.check_device_identifiers(uuid, text, text, text),
  public.check_device_identifiers(uuid, text, text, text),
  emilock_private.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean),
  public.complete_new_sale(uuid, uuid, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, text, bigint, bigint, bigint, int, int, text, date, text, text, text, boolean),
  emilock_private.update_agreement_enrollment_status(uuid, uuid, text, text),
  public.update_agreement_enrollment_status(uuid, uuid, text, text)
  to authenticated;

-- 9. Include additive device source, masked IMEI tails, and optional customer profile fields in retail_snapshot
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
        d.imei1_tail, d.imei2_tail, d.source as device_source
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
revoke execute on function public.retail_snapshot(uuid) from public, anon;
grant execute on function public.retail_snapshot(uuid) to authenticated;
