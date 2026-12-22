-- Phase 1 & Phase 2 Full Platform Extension (RBI-2026 Aligned)
-- Additive migration on top of 20261222070000_device_financing_controls.sql.
-- Adds: GRO & UPI shop settings, dual-IMEI inventory + returns + handover checklists (INV-01),
-- KYC metadata + review (KYC-01), KFS SHA-256 immutability (AGR-01), payment modes & customer disputes,
-- 8-state compliance machine, 8 AM-7 PM IST reminder guard, device_commands queue (QUEUED/DELIVERED/ACKED/FAILED),
-- device_heartbeats (privacy-safe, zero location), 1-hour SLA watchdog with INR 250/hr compensation capped at principal,
-- and append-only compliance_audit_logs.

-- 1. Shop GRO details, UPI merchant VPA, and KFS-disclosed late fee config
alter table public.shops
  add column if not exists gro_name text not null default '',
  add column if not exists gro_email text not null default '',
  add column if not exists gro_phone text not null default '',
  add column if not exists upi_vpa text not null default '',
  add column if not exists late_fee_bps int not null default 0 check (late_fee_bps between 0 and 500);

-- 2. Inventory & Handover (INV-01) — dual IMEI, brand, purchase price, returns, masked tails
alter table public.devices
  add column if not exists brand text,
  add column if not exists imei1 text check (imei1 is null or imei1 ~ '^[0-9]{15}$'),
  add column if not exists imei2 text check (imei2 is null or imei2 ~ '^[0-9]{15}$'),
  add column if not exists purchase_price bigint check (purchase_price is null or purchase_price >= 0),
  add column if not exists default_down_payment bigint check (default_down_payment is null or default_down_payment >= 0),
  add column if not exists returned_at timestamptz,
  add column if not exists return_reason text;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'devices' and column_name = 'imei1_tail'
  ) then
    alter table public.devices
      add column imei1_tail text generated always as (right(imei1, 4)) stored,
      add column imei2_tail text generated always as (right(imei2, 4)) stored;
  end if;
end $$;

alter table public.devices drop constraint if exists devices_distinct_imeis;
alter table public.devices add constraint devices_distinct_imeis
  check (imei1 is null or imei2 is null or imei1 <> imei2);

create unique index if not exists devices_shop_imei1_uniq
  on public.devices(shop, imei1) where imei1 is not null;
create unique index if not exists devices_shop_imei2_uniq
  on public.devices(shop, imei2) where imei2 is not null;

-- Keep raw IMEI1/IMEI2 unreadable via Data API; expose masked tails and non-secret specs only.
grant select(brand, imei1_tail, imei2_tail, purchase_price, default_down_payment, returned_at, return_reason)
  on public.devices to authenticated;

create table if not exists public.device_handovers (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null unique,
  device uuid not null,
  box_sealed_verified boolean not null,
  imei_matched_box boolean not null,
  kfs_explained boolean not null,
  dpc_disclosed boolean not null,
  signer_name text not null check (length(trim(signer_name)) between 1 and 120),
  recorded_at timestamptz not null default now(),
  actor uuid default auth.uid(),
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, device) references public.devices(shop, id)
);
alter table public.device_handovers enable row level security;
revoke all on public.device_handovers from public, anon, authenticated;
grant select on public.device_handovers to authenticated;
drop policy if exists read_handovers on public.device_handovers;
create policy read_handovers on public.device_handovers for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

-- 3. Private KYC metadata & verification workflow (KYC-01)
create table if not exists public.kyc_documents (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  customer uuid not null,
  object_path text not null unique,
  doc_type text not null check (doc_type in ('id_proof', 'address_proof', 'customer_photo', 'signed_consent', 'other')),
  mime_type text not null check (mime_type in ('application/pdf', 'image/jpeg', 'image/png')),
  size_bytes bigint not null check (size_bytes between 1 and 5242880),
  sha256_hex text check (sha256_hex is null or sha256_hex ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending' check (status in ('pending', 'verified', 'rejected')),
  uploaded_by uuid default auth.uid(),
  uploaded_at timestamptz not null default now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text check (review_note is null or length(review_note) <= 500),
  foreign key (shop, customer) references public.customers(shop, id)
);
create index if not exists kyc_docs_by_customer on public.kyc_documents(shop, customer, uploaded_at desc);
alter table public.kyc_documents enable row level security;
revoke all on public.kyc_documents from public, anon, authenticated;
grant select on public.kyc_documents to authenticated;
drop policy if exists owner_read_kyc_docs on public.kyc_documents;
create policy owner_read_kyc_docs on public.kyc_documents for select to authenticated
  using (shop in (select shop from public.members where role = 'owner'));

-- 4. Payment modes (cash, upi, bank_transfer) on ledger entries
alter table public.entries
  add column if not exists payment_mode text not null default 'cash'
    check (payment_mode in ('cash', 'upi', 'bank_transfer'));

-- 5. Immutable financial documents with SHA-256 hash (AGR-01)
alter table public.financial_documents
  add column if not exists sha256_hex text;

update public.financial_documents
set sha256_hex = encode(pg_catalog.sha256(convert_to(payload::text, 'UTF8')), 'hex')
where sha256_hex is null;

create or replace function emilock_private.prevent_mutation()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'Immutable record cannot be modified or deleted' using errcode = '42501';
end $$;

drop trigger if exists zz_immutable_financial_documents on public.financial_documents;
create trigger zz_immutable_financial_documents
  before update or delete on public.financial_documents
  for each row execute function emilock_private.prevent_mutation();

-- 6. Immutable Compliance Audit Logs
create table if not exists public.compliance_audit_logs (
  id uuid primary key default gen_random_uuid(),
  seq bigserial unique not null,
  shop uuid not null references public.shops(id),
  loan uuid,
  actor uuid,
  actor_role text not null,
  event_type text not null,
  from_state text,
  to_state text,
  details jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default now()
);
create index if not exists compliance_audit_by_shop on public.compliance_audit_logs(shop, seq desc);
alter table public.compliance_audit_logs enable row level security;
revoke all on public.compliance_audit_logs from public, anon, authenticated;
grant select on public.compliance_audit_logs to authenticated;
drop policy if exists owner_read_compliance_audit on public.compliance_audit_logs;
create policy owner_read_compliance_audit on public.compliance_audit_logs for select to authenticated
  using (shop in (select shop from public.members where role = 'owner'));

drop trigger if exists zz_immutable_compliance_audit on public.compliance_audit_logs;
create trigger zz_immutable_compliance_audit
  before update or delete on public.compliance_audit_logs
  for each row execute function emilock_private.prevent_mutation();

create or replace function emilock_private.write_compliance_audit(
  p_shop uuid,
  p_loan uuid,
  p_actor_role text,
  p_event_type text,
  p_from_state text,
  p_to_state text,
  p_details jsonb default '{}'::jsonb
)
returns void language sql security definer set search_path = '' as $$
  insert into public.compliance_audit_logs(shop, loan, actor, actor_role, event_type, from_state, to_state, details)
  values (p_shop, p_loan, auth.uid(), p_actor_role, p_event_type, p_from_state, p_to_state, coalesce(p_details, '{}'::jsonb));
$$;

-- 7. Device Enrollment Tokens (SHA-256 hashed only), Command Queue, Heartbeats & SLA Events
create table if not exists emilock_private.device_enrollment_tokens (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null unique,
  device uuid not null unique,
  token_sha256 text not null unique check (token_sha256 ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null default now() + interval '7 days',
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, device) references public.devices(shop, id)
);
alter table emilock_private.device_enrollment_tokens enable row level security;
revoke all on emilock_private.device_enrollment_tokens from public, anon, authenticated;

create table if not exists public.device_commands (
  id uuid primary key default gen_random_uuid(),
  seq bigserial unique not null,
  idempotency_key text not null unique,
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  command_type text not null check (command_type in (
    'REMIND',
    'PARTIAL_RESTRICT',
    'FULL_RESTRICT',
    'UNLOCK',
    'RELEASE_DEVICE'
  )),
  status text not null default 'QUEUED' check (status in ('QUEUED', 'DELIVERED', 'ACKED', 'FAILED')),
  payload jsonb not null default '{}'::jsonb,
  signature_sha256 text not null,
  queued_at timestamptz not null default now(),
  delivered_at timestamptz,
  acked_at timestamptz,
  failed_reason text,
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, device) references public.devices(shop, id)
);
create index if not exists device_commands_queue_idx on public.device_commands(shop, loan, seq desc);
alter table public.device_commands enable row level security;
revoke all on public.device_commands from public, anon, authenticated;
grant select on public.device_commands to authenticated;
drop policy if exists read_device_commands_v2 on public.device_commands;
create policy read_device_commands_v2 on public.device_commands for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

-- Privacy-safe device heartbeats: NO location, contacts, photos, SMS, or call log columns.
create table if not exists public.device_heartbeats (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  applied_state text not null,
  app_version text not null check (length(trim(app_version)) between 1 and 40),
  battery_pct int check (battery_pct is null or battery_pct between 0 and 100),
  network_type text not null default 'unknown' check (network_type in ('wifi', 'cellular', 'offline', 'unknown')),
  recorded_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, device) references public.devices(shop, id)
);
create index if not exists device_heartbeats_loan_idx on public.device_heartbeats(shop, loan, recorded_at desc);
alter table public.device_heartbeats enable row level security;
revoke all on public.device_heartbeats from public, anon, authenticated;
grant select on public.device_heartbeats to authenticated;
drop policy if exists read_device_heartbeats on public.device_heartbeats;
create policy read_device_heartbeats on public.device_heartbeats for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

-- 1-hour SLA watchdog records (INR 250/hr beyond 60 mins, capped at disbursed principal)
create table if not exists public.device_sla_events (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  trigger_type text not null check (trigger_type in ('payment', 'dispute', 'closure', 'manual_restore')),
  command_id uuid unique references public.device_commands(id),
  payment_realised_at timestamptz not null default now(),
  unlock_queued_at timestamptz not null default now(),
  unlock_acked_at timestamptz,
  foreign key (shop, loan) references public.agreements(shop, id)
);
create index if not exists device_sla_loan_idx on public.device_sla_events(shop, loan, unlock_queued_at desc);
alter table public.device_sla_events enable row level security;
revoke all on public.device_sla_events from public, anon, authenticated;
grant select on public.device_sla_events to authenticated;
drop policy if exists read_device_sla on public.device_sla_events;
create policy read_device_sla on public.device_sla_events for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

-- 8. Upgrade immutable financial document generator with KFS, GRO, IMEI tails, restriction timeline & SHA-256
create or replace function emilock_private.issue_document() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  document_kind text;
  digest text;
begin
  if tg_table_name = 'agreements' then
    document_kind := 'agreement';
    select jsonb_build_object(
      'agreement', to_jsonb(new),
      'shop_name', s.name,
      'gro', jsonb_build_object('name', s.gro_name, 'email', s.gro_email, 'phone', s.gro_phone),
      'upi_vpa', s.upi_vpa,
      'device', d.model,
      'device_identifiers', jsonb_build_object(
        'brand', d.brand,
        'model', d.model,
        'serial_tail', d.serial_tail,
        'imei1_tail', d.imei1_tail,
        'imei2_tail', d.imei2_tail
      ),
      'kfs_version', 'KFS-RBI-2026-v1',
      'terms_version', 'EMI-v2-RBI-2026',
      'allocation', 'Oldest unpaid installment first',
      'late_fees', case when s.late_fee_bps > 0 then (s.late_fee_bps / 100.0)::text || '% of overdue installment' else 'None' end,
      'restriction_timeline', jsonb_build_object(
        'dpd_0_29', 'Reminders only (no restrictions)',
        'dpd_30_59', 'Partial restriction after formal default notice; calls/SMS/emergency enabled',
        'dpd_60_plus', 'Full compliant Lock Task restriction after 7-day advance notice',
        'unlock_sla', 'Within 1 hour of payment realisation or open dispute (INR 250/hr compensation thereafter, capped at principal)',
        'release', 'Permanent Device Owner release when balance reaches zero',
        'emergency_access', jsonb_build_array('112', '100', '108'),
        'privacy', 'Zero access to contacts, photos, SMS, call logs, or GPS location'
      ),
      'schedule', (
        select jsonb_agg(jsonb_build_object('date', i.due, 'paise', i.amount) order by i.seq)
        from public.installments i where i.loan = new.id
      )
    )
    into snapshot
    from public.shops s join public.devices d on d.id = new.device
    where s.id = new.shop;
  else
    document_kind := case when new.undo is null then 'receipt' else 'reversal' end;
    select jsonb_build_object(
      'entry', to_jsonb(new),
      'shop_name', s.name,
      'gro', jsonb_build_object('name', s.gro_name, 'email', s.gro_email, 'phone', s.gro_phone),
      'payment_mode', new.payment_mode,
      'customer', a.signer
    )
    into snapshot
    from public.shops s join public.agreements a on a.id = new.loan
    where s.id = new.shop;
  end if;

  digest := encode(pg_catalog.sha256(convert_to(snapshot::text, 'UTF8')), 'hex');
  insert into public.financial_documents(shop, kind, source_id, payload, sha256_hex)
  values (new.shop, document_kind, new.id, snapshot, digest);
  return null;
end $$;

-- 9. 8:00 AM - 7:00 PM IST automated reminder/contact window helper
create or replace function public.is_within_ist_contact_window(p_ts timestamptz default now())
returns boolean language sql immutable set search_path = '' as $$
  select extract(hour from (p_ts at time zone 'Asia/Kolkata')) >= 8
     and extract(hour from (p_ts at time zone 'Asia/Kolkata')) < 19;
$$;

-- 10. 8-state compliance machine derivation
create or replace function emilock_private.derive_compliance_state(p_shop uuid, p_loan uuid)
returns text language sql stable security definer set search_path = '' as $$
  with snap as (
    select * from emilock_private.loan_compliance_snapshot(p_shop, p_loan)
  ),
  pending_unlock as (
    select exists (
      select 1 from public.device_control_commands cmd
      where cmd.shop = p_shop and cmd.loan = p_loan
        and cmd.status = 'pending'
        and cmd.action in ('restore_access', 'release_permanently')
    ) as yes
  )
  select case
    when snap.active_tier = 'released' and not pu.yes then 'RELEASED_COMPLETED'
    when pu.yes then 'UNLOCK_PENDING'
    when snap.active_tier = 'full' then 'FULL_RESTRICTED'
    when snap.active_tier = 'partial' then 'PARTIAL_RESTRICTED'
    when snap.balance = 0 then 'RELEASED_COMPLETED'
    when snap.dpd >= 60 and (
      exists (
        select 1 from public.device_control_notices n
        where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'full_advance_notice'
      )
    ) then 'NOTICE_SENT_FULL'
    when snap.dpd >= 30 and snap.has_partial_notice then 'NOTICE_SENT_PARTIAL'
    when snap.dpd >= 1 then 'REMINDER_ONLY'
    else 'ACTIVE_UNRESTRICTED'
  end
  from snap cross join pending_unlock pu;
$$;

-- 11. Helper to enqueue signed idempotent device_commands + SLA tracking + audit log
create or replace function emilock_private.enqueue_device_command(
  p_shop uuid,
  p_loan uuid,
  p_device uuid,
  p_command_type text,
  p_idempotency_key text,
  p_payload jsonb,
  p_trigger_type text default null,
  p_from_state text default null,
  p_to_state text default null,
  p_actor_role text default 'system'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  cmd_id uuid;
  full_payload jsonb;
  sig text;
begin
  full_payload := coalesce(p_payload, '{}'::jsonb) || jsonb_build_object(
    'command_type', p_command_type,
    'loan_id', p_loan,
    'emergency_numbers', jsonb_build_array('112', '100', '108'),
    'keep_incoming_calls_sms', true,
    'policy_version', 'RBI-2026-v1'
  );
  sig := encode(pg_catalog.sha256(convert_to(p_idempotency_key || ':' || full_payload::text, 'UTF8')), 'hex');

  insert into public.device_commands(idempotency_key, shop, loan, device, command_type, status, payload, signature_sha256)
  values (p_idempotency_key, p_shop, p_loan, p_device, p_command_type, 'QUEUED', full_payload, sig)
  on conflict (idempotency_key) do nothing
  returning id into cmd_id;

  if cmd_id is null then
    select id into cmd_id from public.device_commands where idempotency_key = p_idempotency_key;
    return cmd_id;
  end if;

  if p_command_type in ('UNLOCK', 'RELEASE_DEVICE') and p_trigger_type is not null then
    insert into public.device_sla_events(shop, loan, trigger_type, command_id, payment_realised_at, unlock_queued_at)
    values (p_shop, p_loan, p_trigger_type, cmd_id, now(), now())
    on conflict (command_id) do nothing;
  end if;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, p_actor_role, 'device_command.' || lower(p_command_type),
    p_from_state, p_to_state, jsonb_build_object('command_id', cmd_id, 'trigger', p_trigger_type)
  );
  return cmd_id;
end $$;

-- Mirror device_control_commands insertions into device_commands + SLA + immutable audit log
create or replace function emilock_private.mirror_control_command()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cmd_type text;
  trig_type text;
  role_name text := coalesce((select m.role from public.members m where m.shop = new.shop and m.actor = auth.uid()), 'system');
begin
  cmd_type := case new.action
    when 'request_partial_restriction' then 'PARTIAL_RESTRICT'
    when 'request_full_restriction' then 'FULL_RESTRICT'
    when 'restore_access' then 'UNLOCK'
    when 'release_permanently' then 'RELEASE_DEVICE'
  end;
  trig_type := case
    when new.action = 'release_permanently' then 'closure'
    when new.action = 'restore_access' and new.reason ilike '%dispute%' then 'dispute'
    when new.action = 'restore_access' and new.reason ilike '%payment%' then 'payment'
    when new.action = 'restore_access' then 'manual_restore'
    else null
  end;
  perform emilock_private.enqueue_device_command(
    new.shop,
    new.loan,
    new.device,
    cmd_type,
    'ctrl:' || new.id::text,
    jsonb_build_object('reason', new.reason, 'sla_due_at', new.sla_due_at),
    trig_type,
    null,
    emilock_private.derive_compliance_state(new.shop, new.loan),
    role_name
  );
  return null;
end $$;

drop trigger if exists zz_mirror_control_command on public.device_control_commands;
create trigger zz_mirror_control_command
  after insert on public.device_control_commands
  for each row execute function emilock_private.mirror_control_command();

-- 12. Phase 1 RPCs: Shop GRO/UPI settings, dual-IMEI inventory, handover, returns, KYC metadata, payment modes
create or replace function emilock_private.update_shop_compliance(
  p_shop uuid,
  p_gro_name text,
  p_gro_email text,
  p_gro_phone text,
  p_upi_vpa text,
  p_late_fee_bps int
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_late_fee_bps not between 0 and 500
     or length(trim(coalesce(p_gro_name, ''))) > 120
     or length(trim(coalesce(p_gro_email, ''))) > 160
     or (trim(coalesce(p_gro_phone, '')) <> '' and trim(p_gro_phone) !~ '^[0-9+\- ]{8,20}$')
     or (trim(coalesce(p_upi_vpa, '')) <> '' and trim(p_upi_vpa) !~ '^[A-Za-z0-9._-]{2,64}@[A-Za-z0-9.-]{2,64}$')
  then raise exception 'Invalid shop compliance details' using errcode = '22023'; end if;

  update public.shops
  set gro_name = trim(coalesce(p_gro_name, '')),
      gro_email = trim(coalesce(p_gro_email, '')),
      gro_phone = trim(coalesce(p_gro_phone, '')),
      upi_vpa = trim(coalesce(p_upi_vpa, '')),
      late_fee_bps = p_late_fee_bps
  where id = p_shop;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'shop.compliance_updated', null, null,
    jsonb_build_object('late_fee_bps', p_late_fee_bps, 'upi_configured', trim(coalesce(p_upi_vpa, '')) <> '')
  );
end $$;

create or replace function public.update_shop_compliance(
  p_shop uuid,
  p_gro_name text,
  p_gro_email text,
  p_gro_phone text,
  p_upi_vpa text,
  p_late_fee_bps int
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.update_shop_compliance(p_shop, p_gro_name, p_gro_email, p_gro_phone, p_upi_vpa, p_late_fee_bps);
$$;

create or replace function emilock_private.register_device_inventory(
  p_shop uuid,
  p_brand text,
  p_model text,
  p_serial text,
  p_imei1 text,
  p_imei2 text,
  p_branch text,
  p_purchase_price bigint default null,
  p_down_payment bigint default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  created_id uuid;
  v_imei1 text := nullif(trim(coalesce(p_imei1, '')), '');
  v_imei2 text := nullif(trim(coalesce(p_imei2, '')), '');
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members m join public.shops s on s.id = m.shop
    where m.shop = p_shop and m.actor = auth.uid() and m.role in ('owner', 'clerk') and p_branch = any(s.branches)
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if coalesce(length(trim(p_model)), 0) not between 1 and 120
     or coalesce(upper(trim(p_serial)), '') !~ '^[A-Z0-9-]{5,50}$'
     or (v_imei1 is not null and v_imei1 !~ '^[0-9]{15}$')
     or (v_imei2 is not null and v_imei2 !~ '^[0-9]{15}$')
     or (v_imei1 is not null and v_imei2 is not null and v_imei1 = v_imei2)
  then raise exception 'Invalid device or IMEI details' using errcode = '22023'; end if;

  insert into public.devices(shop, brand, model, serial, imei1, imei2, branch, purchase_price, default_down_payment)
  values (
    p_shop,
    nullif(trim(coalesce(p_brand, '')), ''),
    trim(p_model),
    upper(trim(p_serial)),
    v_imei1,
    v_imei2,
    p_branch,
    p_purchase_price,
    p_down_payment
  )
  returning id into created_id;

  perform emilock_private.write_compliance_audit(
    p_shop, null, (select role from public.members where shop = p_shop and actor = auth.uid()),
    'inventory.registered', null, null,
    jsonb_build_object('device', created_id, 'has_imei1', v_imei1 is not null, 'has_imei2', v_imei2 is not null)
  );
  return created_id;
end $$;

create or replace function public.register_device_inventory(
  p_shop uuid,
  p_brand text,
  p_model text,
  p_serial text,
  p_imei1 text,
  p_imei2 text,
  p_branch text,
  p_purchase_price bigint default null,
  p_down_payment bigint default null
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.register_device_inventory(
    p_shop, p_brand, p_model, p_serial, p_imei1, p_imei2, p_branch, p_purchase_price, p_down_payment
  );
$$;

create or replace function emilock_private.record_device_handover(
  p_shop uuid,
  p_loan uuid,
  p_box_sealed boolean,
  p_imei_matched boolean,
  p_kfs_explained boolean,
  p_dpc_disclosed boolean,
  p_signer_name text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  handover_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if not (coalesce(p_box_sealed, false) and coalesce(p_imei_matched, false)
          and coalesce(p_kfs_explained, false) and coalesce(p_dpc_disclosed, false))
     or coalesce(length(trim(p_signer_name)), 0) not between 1 and 120
  then raise exception 'All handover checklist items and signer name are required' using errcode = '22023'; end if;

  select device into loan_device from public.agreements where shop = p_shop and id = p_loan;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  insert into public.device_handovers(
    shop, loan, device, box_sealed_verified, imei_matched_box, kfs_explained, dpc_disclosed, signer_name
  )
  values (p_shop, p_loan, loan_device, true, true, true, true, trim(p_signer_name))
  returning id into handover_id;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'handover.signed', null, null,
    jsonb_build_object('handover_id', handover_id)
  );
  return handover_id;
end $$;

create or replace function public.record_device_handover(
  p_shop uuid,
  p_loan uuid,
  p_box_sealed boolean,
  p_imei_matched boolean,
  p_kfs_explained boolean,
  p_dpc_disclosed boolean,
  p_signer_name text
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.record_device_handover(
    p_shop, p_loan, p_box_sealed, p_imei_matched, p_kfs_explained, p_dpc_disclosed, p_signer_name
  );
$$;

create or replace function emilock_private.record_device_return(
  p_shop uuid,
  p_device uuid,
  p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  active_loan uuid;
  snap record;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if coalesce(length(trim(p_reason)), 0) not between 3 and 500 then
    raise exception 'Return reason is required' using errcode = '22023';
  end if;
  select id into active_loan from public.agreements where shop = p_shop and device = p_device;
  if found then
    select * into snap from emilock_private.loan_compliance_snapshot(p_shop, active_loan);
    if snap.balance > 0 then
      raise exception 'Cannot return device while loan balance remains unpaid' using errcode = 'EM110';
    end if;
  end if;
  update public.devices
  set returned_at = now(), return_reason = trim(p_reason)
  where shop = p_shop and id = p_device;
  if not found then raise exception 'Device unavailable' using errcode = '42501'; end if;
  perform emilock_private.write_compliance_audit(
    p_shop, active_loan, 'owner', 'inventory.returned', null, null,
    jsonb_build_object('device', p_device, 'reason', trim(p_reason))
  );
end $$;

create or replace function public.record_device_return(p_shop uuid, p_device uuid, p_reason text)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.record_device_return(p_shop, p_device, p_reason);
$$;

-- KYC metadata RPCs
create or replace function emilock_private.record_kyc_document(
  p_shop uuid,
  p_customer uuid,
  p_object_path text,
  p_doc_type text,
  p_mime_type text,
  p_size_bytes bigint,
  p_sha256_hex text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  created_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_object_path !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/[a-f0-9-]{36}[.](pdf|jpg|png)$'
     or split_part(p_object_path, '/', 1) <> p_shop::text
     or split_part(p_object_path, '/', 2) <> p_customer::text
  then raise exception 'Invalid KYC storage path' using errcode = '22023'; end if;

  insert into public.kyc_documents(shop, customer, object_path, doc_type, mime_type, size_bytes, sha256_hex)
  values (p_shop, p_customer, p_object_path, p_doc_type, p_mime_type, p_size_bytes, nullif(trim(coalesce(p_sha256_hex, '')), ''))
  returning id into created_id;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'kyc.uploaded', null, 'pending',
    jsonb_build_object('kyc_id', created_id, 'customer', p_customer, 'doc_type', p_doc_type)
  );
  return created_id;
end $$;

create or replace function public.record_kyc_document(
  p_shop uuid,
  p_customer uuid,
  p_object_path text,
  p_doc_type text,
  p_mime_type text,
  p_size_bytes bigint,
  p_sha256_hex text default null
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.record_kyc_document(p_shop, p_customer, p_object_path, p_doc_type, p_mime_type, p_size_bytes, p_sha256_hex);
$$;

create or replace function emilock_private.review_kyc_document(
  p_shop uuid,
  p_doc_id uuid,
  p_status text,
  p_note text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  old_status text;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_status not in ('verified', 'rejected') then
    raise exception 'Invalid KYC review status' using errcode = '22023';
  end if;
  select status into old_status from public.kyc_documents where shop = p_shop and id = p_doc_id;
  if not found then raise exception 'KYC document not found' using errcode = '42501'; end if;

  update public.kyc_documents
  set status = p_status, reviewed_by = auth.uid(), reviewed_at = now(), review_note = nullif(trim(coalesce(p_note, '')), '')
  where shop = p_shop and id = p_doc_id;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'kyc.reviewed', old_status, p_status,
    jsonb_build_object('kyc_id', p_doc_id)
  );
end $$;

create or replace function public.review_kyc_document(p_shop uuid, p_doc_id uuid, p_status text, p_note text)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.review_kyc_document(p_shop, p_doc_id, p_status, p_note);
$$;

-- Payment RPC supporting cash, upi, and bank_transfer
create or replace function emilock_private.post_payment(
  p_shop uuid,
  p_loan uuid,
  p_amount bigint,
  p_ref text,
  p_mode text default 'cash'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  reference text := upper(trim(p_ref));
  existing public.entries%rowtype;
  posted_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_amount is null or p_amount <= 0 or coalesce(reference, '') = ''
     or p_mode not in ('cash', 'upi', 'bank_transfer') then
    raise exception 'Invalid payment' using errcode = '22023';
  end if;
  perform 1 from public.agreements where shop = p_shop and id = p_loan for update;
  if not found then raise exception 'Unavailable' using errcode = '42501'; end if;
  select * into existing from public.entries where shop = p_shop and ref = reference;
  if found then
    if existing.loan = p_loan and existing.amount = p_amount and existing.undo is null then
      return existing.id;
    end if;
    raise exception 'Payment reference already used' using errcode = '23505';
  end if;
  insert into public.entries(shop, loan, amount, ref, payment_mode)
  values (p_shop, p_loan, p_amount, reference, p_mode) returning id into posted_id;
  return posted_id;
end $$;

create or replace function public.post_payment(
  p_shop uuid,
  p_loan uuid,
  p_amount bigint,
  p_ref text,
  p_mode text default 'cash'
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.post_payment(p_shop, p_loan, p_amount, p_ref, p_mode);
$$;

-- Allow verified customer to open a dispute on their own agreement (triggers 1-hr unlock SLA!)
create or replace function emilock_private.lock_disputed_agreement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('emilock.customer_dispute', true) = '1' then
    perform 1 from public.agreements where shop = new.shop and id = new.loan for update;
    if not found then raise exception 'Unavailable' using errcode = '42501'; end if;
    return new;
  end if;
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = new.shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  perform 1 from public.agreements where shop = new.shop and id = new.loan for update;
  if not found then raise exception 'Unavailable' using errcode = '42501'; end if;
  return new;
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
  join auth.users u on u.id = ca.account and u.email_confirmed_at is not null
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

create or replace function public.customer_open_dispute(p_agreement uuid, p_reason text)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.customer_open_dispute(p_agreement, p_reason);
$$;

-- 13. Phase 2 RPCs: Automated 8 AM-7 PM IST reminders, Enrollment Token, Poll/ACK/Heartbeat, SLA Watchdog
create or replace function emilock_private.queue_automated_reminder(
  p_shop uuid,
  p_loan uuid,
  p_channel text,
  p_note text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  cmd_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if not public.is_within_ist_contact_window(now()) then
    raise exception 'Automated reminders are allowed only between 8:00 AM and 7:00 PM IST' using errcode = 'EM109';
  end if;
  if p_channel not in ('sms', 'email', 'in_app', 'written')
     or coalesce(length(trim(p_note)), 0) not between 3 and 500 then
    raise exception 'Invalid reminder details' using errcode = '22023';
  end if;
  select device into loan_device from public.agreements where shop = p_shop and id = p_loan;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  insert into public.device_control_notices(shop, loan, notice_type, channel, note, actor)
  values (p_shop, p_loan, 'reminder', p_channel, trim(p_note), auth.uid());

  cmd_id := emilock_private.enqueue_device_command(
    p_shop, p_loan, loan_device, 'REMIND',
    'remind:' || gen_random_uuid()::text,
    jsonb_build_object('channel', p_channel, 'note', trim(p_note)),
    null,
    null,
    emilock_private.derive_compliance_state(p_shop, p_loan),
    'owner'
  );
  return cmd_id;
end $$;

create or replace function public.queue_automated_reminder(p_shop uuid, p_loan uuid, p_channel text, p_note text)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.queue_automated_reminder(p_shop, p_loan, p_channel, p_note);
$$;

create or replace function emilock_private.issue_device_enrollment_token(p_shop uuid, p_loan uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  raw_token text;
  token_hash text;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  select device into loan_device from public.agreements where shop = p_shop and id = p_loan;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  raw_token := encode(convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text, 'UTF8'), 'hex');
  token_hash := encode(pg_catalog.sha256(convert_to(raw_token, 'UTF8')), 'hex');

  insert into emilock_private.device_enrollment_tokens(shop, loan, device, token_sha256, expires_at, created_by)
  values (p_shop, p_loan, loan_device, token_hash, now() + interval '7 days', auth.uid())
  on conflict (loan) do update set
    token_sha256 = excluded.token_sha256,
    expires_at = excluded.expires_at,
    created_by = auth.uid(),
    created_at = now();

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'dpc.enrollment_token_issued', null, null,
    jsonb_build_object('device', loan_device)
  );
  return raw_token;
end $$;

create or replace function public.issue_device_enrollment_token(p_shop uuid, p_loan uuid)
returns text language sql security invoker set search_path = '' as $$
  select emilock_private.issue_device_enrollment_token(p_shop, p_loan);
$$;

-- Device poll, ack, and privacy-safe heartbeat (verified customer session OR valid hashed enrollment token)
create or replace function emilock_private.verify_device_caller(p_agreement uuid, p_enrollment_token text default null)
returns table(shop uuid, device uuid) language sql stable security definer set search_path = '' as $$
  select a.shop, a.device
  from public.agreements a
  where a.id = p_agreement and (
    exists (
      select 1 from emilock_private.customer_accounts ca
      join auth.users u on u.id = ca.account and u.email_confirmed_at is not null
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

create or replace function emilock_private.device_poll_commands(p_agreement uuid, p_enrollment_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  rows_json jsonb;
begin
  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.device_commands
  set status = 'DELIVERED', delivered_at = coalesce(delivered_at, now())
  where shop = caller.shop and loan = p_agreement and status = 'QUEUED';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'idempotency_key', c.idempotency_key,
    'command_type', c.command_type,
    'status', c.status,
    'payload', c.payload,
    'signature_sha256', c.signature_sha256,
    'queued_at', c.queued_at
  ) order by c.seq asc), '[]')
  into rows_json
  from public.device_commands c
  where c.shop = caller.shop and c.loan = p_agreement and c.status in ('QUEUED', 'DELIVERED');

  return rows_json;
end $$;

create or replace function public.device_poll_commands(p_agreement uuid, p_enrollment_token text default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.device_poll_commands(p_agreement, p_enrollment_token);
$$;

create or replace function emilock_private.device_ack_command(
  p_agreement uuid,
  p_command_id uuid,
  p_status text,
  p_failed_reason text default null,
  p_enrollment_token text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  cmd_row public.device_commands%rowtype;
begin
  if p_status not in ('ACKED', 'FAILED') then
    raise exception 'Invalid ACK status' using errcode = '22023';
  end if;
  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.device_commands
  set status = p_status,
      acked_at = case when p_status = 'ACKED' then now() else acked_at end,
      failed_reason = case when p_status = 'FAILED' then nullif(trim(coalesce(p_failed_reason, '')), '') else null end
  where shop = caller.shop and loan = p_agreement and id = p_command_id and status in ('QUEUED', 'DELIVERED')
  returning * into cmd_row;
  if not found then return; end if;

  if p_status = 'ACKED' then
    update public.device_sla_events
    set unlock_acked_at = coalesce(unlock_acked_at, now())
    where command_id = cmd_row.id;

    if cmd_row.idempotency_key like 'ctrl:%' then
      update public.device_control_commands
      set status = 'completed', completed_at = now()
      where shop = caller.shop and id = substring(cmd_row.idempotency_key from 6)::uuid
        and status = 'pending';
    end if;
  end if;

  perform emilock_private.write_compliance_audit(
    caller.shop, p_agreement, 'device', 'device_command.' || lower(p_status),
    null, emilock_private.derive_compliance_state(caller.shop, p_agreement),
    jsonb_build_object('command_id', cmd_row.id, 'command_type', cmd_row.command_type, 'failed_reason', cmd_row.failed_reason)
  );
end $$;

create or replace function public.device_ack_command(
  p_agreement uuid,
  p_command_id uuid,
  p_status text,
  p_failed_reason text default null,
  p_enrollment_token text default null
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.device_ack_command(p_agreement, p_command_id, p_status, p_failed_reason, p_enrollment_token);
$$;

create or replace function emilock_private.device_send_heartbeat(
  p_agreement uuid,
  p_applied_state text,
  p_app_version text,
  p_battery_pct int default null,
  p_network_type text default 'unknown',
  p_enrollment_token text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller record;
begin
  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;
  if coalesce(length(trim(p_app_version)), 0) not between 1 and 40
     or (p_battery_pct is not null and p_battery_pct not between 0 and 100)
     or p_network_type not in ('wifi', 'cellular', 'offline', 'unknown') then
    raise exception 'Invalid heartbeat' using errcode = '22023';
  end if;

  insert into public.device_heartbeats(shop, loan, device, applied_state, app_version, battery_pct, network_type)
  values (caller.shop, p_agreement, caller.device, trim(p_applied_state), trim(p_app_version), p_battery_pct, p_network_type);
end $$;

create or replace function public.device_send_heartbeat(
  p_agreement uuid,
  p_applied_state text,
  p_app_version text,
  p_battery_pct int default null,
  p_network_type text default 'unknown',
  p_enrollment_token text default null
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.device_send_heartbeat(p_agreement, p_applied_state, p_app_version, p_battery_pct, p_network_type, p_enrollment_token);
$$;

-- 1-hour SLA & INR 250/hr compensation report (capped at principal = price - deposit)
create or replace function emilock_private.device_sla_report(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'loan', s.loan,
      'customer_name', c.name,
      'model', d.model,
      'trigger_type', s.trigger_type,
      'payment_realised_at', s.payment_realised_at,
      'unlock_queued_at', s.unlock_queued_at,
      'unlock_acked_at', s.unlock_acked_at,
      'elapsed_minutes', greatest(0, round(extract(epoch from (coalesce(s.unlock_acked_at, now()) - s.payment_realised_at)) / 60.0)::int),
      'sla_breached', coalesce(s.unlock_acked_at, now()) > (s.payment_realised_at + interval '1 hour'),
      'compensation_inr', least(
        ((a.price - a.deposit) / 100)::int,
        greatest(0, ceil(extract(epoch from (coalesce(s.unlock_acked_at, now()) - (s.payment_realised_at + interval '1 hour'))) / 3600.0)::int) * 250
      ),
      'principal_inr', ((a.price - a.deposit) / 100)::int,
      'compliance_state', emilock_private.derive_compliance_state(s.shop, s.loan)
    ) order by s.unlock_queued_at desc)
    from public.device_sla_events s
    join public.agreements a on a.shop = s.shop and a.id = s.loan
    join public.customers c on c.shop = a.shop and c.id = a.customer
    join public.devices d on d.shop = a.shop and d.id = a.device
    where s.shop = p_shop
  ), '[]');
end $$;

create or replace function public.device_sla_report(p_shop uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.device_sla_report(p_shop);
$$;

-- Extend customer_device_policy with 8-state machine, GRO details, UPI VPA, and SLA visibility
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
  join auth.users u on u.id = ca.account and u.email_confirmed_at is not null
  join public.agreements a on a.shop = ca.shop and a.customer = ca.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  join public.shops s on s.id = a.shop
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where ca.account = auth.uid();
$$;

-- Extend device_control_overview with 8-state machine, dual-IMEI tails, handover flag & privacy-safe heartbeat
create or replace function emilock_private.device_control_overview(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(item order by (item->>'dpd')::int desc, item->>'model' asc)
    from (
      select jsonb_build_object(
        'loan', a.id,
        'device', a.device,
        'brand', d.brand,
        'model', d.model,
        'serial_tail', d.serial_tail,
        'imei1_tail', d.imei1_tail,
        'imei2_tail', d.imei2_tail,
        'customer_name', c.name,
        'branch', d.branch,
        'balance', snap.balance,
        'dpd', snap.dpd,
        'overdue_amount', snap.overdue_amount,
        'on_hold', snap.on_hold,
        'active_tier', snap.active_tier,
        'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
        'handover_signed', exists (
          select 1 from public.device_handovers h where h.shop = a.shop and h.loan = a.id
        ),
        'has_partial_notice', snap.has_partial_notice,
        'has_full_advance_notice', snap.has_full_advance_notice,
        'full_notice_ready_at', snap.full_notice_ready_at,
        'latest_heartbeat', (
          select jsonb_build_object(
            'applied_state', hb.applied_state,
            'app_version', hb.app_version,
            'battery_pct', hb.battery_pct,
            'network_type', hb.network_type,
            'recorded_at', hb.recorded_at
          )
          from public.device_heartbeats hb
          where hb.shop = a.shop and hb.loan = a.id
          order by hb.recorded_at desc
          limit 1
        ),
        'pending_command', (
          select jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at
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
            'app_version', st.app_version,
            'last_checkin_at', st.last_checkin_at
          )
          from public.device_management_status st
          where st.shop = a.shop and st.loan = a.id
        ),
        'notices', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', n.id,
            'notice_type', n.notice_type,
            'channel', n.channel,
            'note', n.note,
            'sent_at', n.sent_at
          ) order by n.sent_at desc)
          from (
            select * from public.device_control_notices n2
            where n2.shop = a.shop and n2.loan = a.id
            order by n2.sent_at desc
            limit 10
          ) n
        ), '[]'),
        'commands', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'status', cmd.status,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at,
            'completed_at', cmd.completed_at
          ) order by cmd.seq desc)
          from (
            select * from public.device_control_commands cmd2
            where cmd2.shop = a.shop and cmd2.loan = a.id
            order by cmd2.seq desc
            limit 10
          ) cmd
        ), '[]')
      ) as item
      from public.agreements a
      join public.customers c on c.shop = a.shop and c.id = a.customer
      join public.devices d on d.shop = a.shop and d.id = a.device
      cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
      where a.shop = p_shop
    ) rows
  ), '[]');
end $$;

create or replace function emilock_private.export_compliance_audit(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id,
      'seq', l.seq,
      'loan', l.loan,
      'actor_role', l.actor_role,
      'event_type', l.event_type,
      'from_state', l.from_state,
      'to_state', l.to_state,
      'details', l.details,
      'recorded_at', l.recorded_at
    ) order by l.seq desc)
    from (
      select * from public.compliance_audit_logs where shop = p_shop order by seq desc limit 500
    ) l
  ), '[]');
end $$;

create or replace function public.export_compliance_audit(p_shop uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.export_compliance_audit(p_shop);
$$;

-- Strict grants & revokes (zero anonymous execution)
revoke execute on function
  emilock_private.export_compliance_audit(uuid),
  public.export_compliance_audit(uuid),
  emilock_private.prevent_mutation(),
  emilock_private.write_compliance_audit(uuid, uuid, text, text, text, text, jsonb),
  emilock_private.derive_compliance_state(uuid, uuid),
  emilock_private.enqueue_device_command(uuid, uuid, uuid, text, text, jsonb, text, text, text, text),
  emilock_private.mirror_control_command(),
  emilock_private.verify_device_caller(uuid, text),
  emilock_private.update_shop_compliance(uuid, text, text, text, text, int),
  public.update_shop_compliance(uuid, text, text, text, text, int),
  emilock_private.register_device_inventory(uuid, text, text, text, text, text, text, bigint, bigint),
  public.register_device_inventory(uuid, text, text, text, text, text, text, bigint, bigint),
  emilock_private.record_device_handover(uuid, uuid, boolean, boolean, boolean, boolean, text),
  public.record_device_handover(uuid, uuid, boolean, boolean, boolean, boolean, text),
  emilock_private.record_device_return(uuid, uuid, text),
  public.record_device_return(uuid, uuid, text),
  emilock_private.record_kyc_document(uuid, uuid, text, text, text, bigint, text),
  public.record_kyc_document(uuid, uuid, text, text, text, bigint, text),
  emilock_private.review_kyc_document(uuid, uuid, text, text),
  public.review_kyc_document(uuid, uuid, text, text),
  emilock_private.post_payment(uuid, uuid, bigint, text, text),
  public.post_payment(uuid, uuid, bigint, text, text),
  emilock_private.customer_open_dispute(uuid, text),
  public.customer_open_dispute(uuid, text),
  emilock_private.queue_automated_reminder(uuid, uuid, text, text),
  public.queue_automated_reminder(uuid, uuid, text, text),
  emilock_private.issue_device_enrollment_token(uuid, uuid),
  public.issue_device_enrollment_token(uuid, uuid),
  emilock_private.device_poll_commands(uuid, text),
  public.device_poll_commands(uuid, text),
  emilock_private.device_ack_command(uuid, uuid, text, text, text),
  public.device_ack_command(uuid, uuid, text, text, text),
  emilock_private.device_send_heartbeat(uuid, text, text, int, text, text),
  public.device_send_heartbeat(uuid, text, text, int, text, text),
  emilock_private.device_sla_report(uuid),
  public.device_sla_report(uuid),
  public.is_within_ist_contact_window(timestamptz)
  from public, anon, authenticated;

grant execute on function
  emilock_private.export_compliance_audit(uuid),
  public.export_compliance_audit(uuid),
  public.is_within_ist_contact_window(timestamptz),
  emilock_private.update_shop_compliance(uuid, text, text, text, text, int),
  public.update_shop_compliance(uuid, text, text, text, text, int),
  emilock_private.register_device_inventory(uuid, text, text, text, text, text, text, bigint, bigint),
  public.register_device_inventory(uuid, text, text, text, text, text, text, bigint, bigint),
  emilock_private.record_device_handover(uuid, uuid, boolean, boolean, boolean, boolean, text),
  public.record_device_handover(uuid, uuid, boolean, boolean, boolean, boolean, text),
  emilock_private.record_device_return(uuid, uuid, text),
  public.record_device_return(uuid, uuid, text),
  emilock_private.record_kyc_document(uuid, uuid, text, text, text, bigint, text),
  public.record_kyc_document(uuid, uuid, text, text, text, bigint, text),
  emilock_private.review_kyc_document(uuid, uuid, text, text),
  public.review_kyc_document(uuid, uuid, text, text),
  emilock_private.post_payment(uuid, uuid, bigint, text, text),
  public.post_payment(uuid, uuid, bigint, text, text),
  emilock_private.customer_open_dispute(uuid, text),
  public.customer_open_dispute(uuid, text),
  emilock_private.queue_automated_reminder(uuid, uuid, text, text),
  public.queue_automated_reminder(uuid, uuid, text, text),
  emilock_private.issue_device_enrollment_token(uuid, uuid),
  public.issue_device_enrollment_token(uuid, uuid),
  emilock_private.device_poll_commands(uuid, text),
  public.device_poll_commands(uuid, text),
  emilock_private.device_ack_command(uuid, uuid, text, text, text),
  public.device_ack_command(uuid, uuid, text, text, text),
  emilock_private.device_send_heartbeat(uuid, text, text, int, text, text),
  public.device_send_heartbeat(uuid, text, text, int, text, text),
  emilock_private.device_sla_report(uuid),
  public.device_sla_report(uuid)
  to authenticated;
