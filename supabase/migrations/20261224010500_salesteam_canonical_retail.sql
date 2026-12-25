-- SAlesTEam — Complete Retail Architecture Simplification (Additive & Non-Destructive)
-- Canonical Entities:
--   1. public.customers (Customer Master + merged person profile)
--   2. public.devices + public.inventory_movements (Central Device Master + Optional Inventory)
--   3. public.sales + public.sale_items + public.sale_payments + public.sale_guarantors + public.sale_documents
-- Preserves all existing EmiLock, Safety Guard, Family Guard, Android, and Customer Web contracts.

-- ============================================================================
-- 1. CUSTOMER MASTER (canonical entity; raw phone/alt_phone remain SELECT-revoked)
-- ============================================================================
alter table public.customers
  add column if not exists alt_phone text check (alt_phone is null or alt_phone ~ '^[0-9]{10}$'),
  add column if not exists alt_phone_tail text generated always as (
    case when alt_phone is null then null else right(alt_phone, 4) end
  ) stored,
  add column if not exists occupation text check (occupation is null or length(trim(occupation)) <= 120),
  add column if not exists photo_path text check (photo_path is null or length(trim(photo_path)) <= 300),
  add column if not exists signature_path text check (signature_path is null or length(trim(signature_path)) <= 300),
  add column if not exists status text not null default 'active'
    check (status in ('active', 'inactive', 'archived')),
  add column if not exists created_by uuid default auth.uid(),
  add column if not exists created_at timestamptz not null default now();

update public.customers
set status = case when archived_at is not null then 'archived' else 'active' end,
    created_at = coalesce(consent_at, created_at, now())
where true;

grant select(alt_phone_tail, occupation, photo_path, signature_path, status, created_by, created_at)
  on public.customers to authenticated;

-- Expand KYC doc types cleanly to cover canonical customer photos, signatures & guarantor acceptance docs
alter table public.kyc_documents drop constraint if exists kyc_documents_doc_type_check;
alter table public.kyc_documents
  add constraint kyc_documents_doc_type_check check (
    doc_type in (
      'id_proof',
      'address_proof',
      'customer_photo',
      'signed_consent',
      'profile_photo',
      'signature',
      'supporting',
      'guarantor_acceptance',
      'other'
    )
  );

-- ============================================================================
-- 2. CENTRAL DEVICE MASTER & OPTIONAL INVENTORY MOVEMENTS
-- ============================================================================
alter table public.devices
  add column if not exists ram_gb integer check (ram_gb is null or ram_gb between 1 and 256),
  add column if not exists storage_gb integer check (storage_gb is null or storage_gb between 8 and 4096),
  add column if not exists color text check (color is null or length(trim(color)) <= 60),
  add column if not exists purchase_date date,
  add column if not exists warranty_until date,
  add column if not exists condition text not null default 'new'
    check (condition in ('new', 'open_box', 'refurbished', 'used', 'returned', 'damaged')),
  add column if not exists lifecycle_status text not null default 'available'
    check (lifecycle_status in ('available', 'reserved', 'sold', 'returned', 'retired', 'archived')),
  add column if not exists photo_paths jsonb not null default '[]'::jsonb,
  add column if not exists created_at timestamptz not null default now();

update public.devices
set lifecycle_status = case
  when archived_at is not null then 'archived'
  when sold then 'sold'
  when returned_at is not null then 'returned'
  else 'available'
end
where true;

grant select(ram_gb, storage_gb, color, purchase_date, warranty_until, condition, lifecycle_status, photo_paths, created_at)
  on public.devices to authenticated;

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id),
  device_id uuid not null,
  sale_id uuid,
  movement_type text not null check (
    movement_type in ('stock_in', 'reserved', 'released_reservation', 'sold', 'returned', 'resold', 'adjustment', 'retired')
  ),
  quantity integer not null default 1,
  note text check (note is null or length(trim(note)) <= 500),
  actor uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (shop, device_id) references public.devices(shop, id)
);
create index if not exists inventory_movements_shop_device_idx
  on public.inventory_movements(shop, device_id, created_at desc);

alter table public.inventory_movements enable row level security;
revoke all on public.inventory_movements from public, anon, authenticated;
grant select on public.inventory_movements to authenticated;
drop policy if exists read_inventory_movements on public.inventory_movements;
create policy read_inventory_movements on public.inventory_movements for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier', 'clerk')));

-- ============================================================================
-- 3. CANONICAL SALES MODULE (supports Cash & EMI without forcing agreements on Cash)
-- ============================================================================
create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id),
  branch text not null check (length(trim(branch)) between 1 and 80),
  salesperson uuid default auth.uid(),
  customer uuid not null,
  sale_type text not null check (sale_type in ('cash', 'emi', 'mixed')),
  status text not null default 'completed'
    check (status in ('draft', 'active', 'completed', 'cancelled', 'voided', 'returned')),
  subtotal_amount bigint not null check (subtotal_amount >= 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  tax_amount bigint not null default 0 check (tax_amount >= 0),
  total_amount bigint not null check (total_amount >= 0),
  down_payment bigint not null default 0 check (down_payment >= 0),
  paid_amount bigint not null default 0 check (paid_amount >= 0),
  agreement_id uuid unique references public.agreements(id),
  signer text not null default '' check (length(trim(signer)) <= 120),
  notes text check (notes is null or length(trim(notes)) <= 1000),
  sold_at timestamptz not null default now(),
  cancelled_at timestamptz,
  voided_at timestamptz,
  returned_at timestamptz,
  created_at timestamptz not null default now(),
  unique (shop, id),
  foreign key (shop, customer) references public.customers(shop, id)
);
create index if not exists sales_shop_sold_idx on public.sales(shop, sold_at desc);
create index if not exists sales_shop_customer_idx on public.sales(shop, customer, sold_at desc);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  sale_id uuid not null,
  device_id uuid,
  description text not null default '' check (length(trim(description)) <= 200),
  quantity integer not null default 1 check (quantity > 0),
  unit_price bigint not null check (unit_price >= 0),
  discount_amount bigint not null default 0 check (discount_amount >= 0),
  line_total bigint not null check (line_total >= 0),
  device_source text not null default 'inventory' check (device_source in ('inventory', 'ad_hoc_sale')),
  status text not null default 'sold' check (status in ('sold', 'returned', 'voided', 'cancelled')),
  created_at timestamptz not null default now(),
  foreign key (shop, sale_id) references public.sales(shop, id) on delete cascade,
  foreign key (shop, device_id) references public.devices(shop, id)
);
create index if not exists sale_items_shop_sale_idx on public.sale_items(shop, sale_id);
create index if not exists sale_items_shop_device_idx on public.sale_items(shop, device_id);
create unique index if not exists sale_items_active_device_uniq
  on public.sale_items(device_id)
  where device_id is not null and status = 'sold';

create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id),
  sale_id uuid not null,
  loan_id uuid references public.agreements(id),
  entry_id uuid unique references public.entries(id),
  kind text not null default 'payment'
    check (kind in ('down_payment', 'installment', 'partial', 'advance', 'full_settlement', 'reversal', 'refund')),
  payment_mode text not null default 'cash'
    check (payment_mode in ('cash', 'upi', 'bank_transfer', 'razorpay', 'card', 'other')),
  amount bigint not null check (amount <> 0),
  ref text not null check (length(trim(ref)) between 1 and 100),
  undo_payment_id uuid unique references public.sale_payments(id),
  reason text check (reason is null or length(trim(reason)) <= 500),
  posted_at timestamptz not null default now(),
  actor uuid default auth.uid(),
  unique (shop, ref),
  foreign key (shop, sale_id) references public.sales(shop, id) on delete cascade
);
create index if not exists sale_payments_shop_sale_idx on public.sale_payments(shop, sale_id, posted_at desc);
create index if not exists sale_payments_loan_idx on public.sale_payments(loan_id);

-- Guarantors modeled strictly as customer-to-sale relationships (replacing standalone Guarantors)
create table if not exists public.sale_guarantors (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id),
  sale_id uuid,
  loan_id uuid,
  guarantor_customer_id uuid not null,
  relationship_type text not null default 'Family' check (length(trim(relationship_type)) between 1 and 60),
  role_kind text not null default 'guarantor' check (role_kind in ('reference', 'guarantor')),
  accepted_at timestamptz,
  acceptance_note text check (acceptance_note is null or length(trim(acceptance_note)) <= 500),
  acceptance_document_id uuid,
  signature_path text check (signature_path is null or length(trim(signature_path)) <= 300),
  legacy_guarantor_id uuid,
  revoked_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check (sale_id is not null or loan_id is not null),
  check (role_kind <> 'guarantor' or accepted_at is not null),
  foreign key (shop, sale_id) references public.sales(shop, id) on delete cascade,
  foreign key (shop, loan_id) references public.agreements(shop, id) on delete cascade,
  foreign key (shop, guarantor_customer_id) references public.customers(shop, id)
);
create unique index if not exists sale_guarantors_active_sale_uniq
  on public.sale_guarantors(shop, sale_id, guarantor_customer_id)
  where sale_id is not null and revoked_at is null;
create unique index if not exists sale_guarantors_active_loan_uniq
  on public.sale_guarantors(shop, loan_id, guarantor_customer_id)
  where loan_id is not null and revoked_at is null;
create index if not exists sale_guarantors_customer_idx
  on public.sale_guarantors(shop, guarantor_customer_id);

create table if not exists public.sale_documents (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id),
  sale_id uuid,
  loan_id uuid,
  sale_guarantor_id uuid references public.sale_guarantors(id) on delete set null,
  customer_id uuid,
  doc_kind text not null check (
    doc_kind in ('invoice', 'agreement', 'guarantor_acceptance', 'payment_receipt', 'handover', 'supporting')
  ),
  object_path text check (object_path is null or length(trim(object_path)) <= 300),
  payload jsonb not null default '{}'::jsonb,
  sha256_hex text check (sha256_hex is null or sha256_hex ~ '^[a-f0-9]{64}$'),
  issued_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  foreign key (shop, sale_id) references public.sales(shop, id) on delete cascade,
  foreign key (shop, customer_id) references public.customers(shop, id)
);
create index if not exists sale_documents_shop_sale_idx on public.sale_documents(shop, sale_id, issued_at desc);
create index if not exists sale_documents_guarantor_idx on public.sale_documents(sale_guarantor_id);
create index if not exists sale_documents_shop_customer_idx on public.sale_documents(shop, customer_id);

-- RLS & append-only protections on new canonical retail tables
do $$
declare t text;
begin
  foreach t in array array['sales', 'sale_items', 'sale_payments', 'sale_guarantors', 'sale_documents'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format(
      'drop policy if exists read_tenant_rows on public.%I; create policy read_tenant_rows on public.%I for select to authenticated using (shop in (select shop from public.members where role in (''owner'', ''cashier'')))',
      t, t
    );
  end loop;
end $$;

-- Protect historical sale_payments & sale_documents from silent update/delete
drop trigger if exists zz_immutable_sale_payments on public.sale_payments;
create trigger zz_immutable_sale_payments
  before update or delete on public.sale_payments
  for each row execute function emilock_private.prevent_mutation();

drop trigger if exists zz_immutable_sale_documents on public.sale_documents;
create trigger zz_immutable_sale_documents
  before update or delete on public.sale_documents
  for each row execute function emilock_private.prevent_mutation();

-- Audit change triggers on canonical sales & sale_guarantors
drop trigger if exists log_change on public.sales;
create trigger log_change after insert or update or delete on public.sales
  for each row execute function public.log_change();

drop trigger if exists log_change on public.sale_guarantors;
create trigger log_change after insert or update or delete on public.sale_guarantors
  for each row execute function public.log_change();

-- ============================================================================
-- 4. SYNC TRIGGERS & NON-DESTRUCTIVE BACKFILL FROM LEGACY TABLES
-- ============================================================================

-- Backfill existing agreements into public.sales + public.sale_items
insert into public.sales(
  id, shop, branch, salesperson, customer, sale_type, status,
  subtotal_amount, discount_amount, tax_amount, total_amount, down_payment, paid_amount,
  agreement_id, signer, sold_at, cancelled_at, voided_at, returned_at, created_at
)
select
  a.id,
  a.shop,
  coalesce(d.branch, 'Main'),
  a.actor,
  a.customer,
  'emi',
  case
    when a.voided_at is not null then 'voided'
    when a.cancelled_at is not null then 'cancelled'
    when a.return_closed_at is not null then 'returned'
    when coalesce((select sum(e.amount) from public.entries e where e.loan = a.id), 0)
      >= coalesce((select sum(i.amount) from public.installments i where i.loan = a.id), 0)
      and coalesce((select sum(i.amount) from public.installments i where i.loan = a.id), 0) > 0
      then 'completed'
    else 'active'
  end,
  a.price,
  0,
  0,
  a.deposit + coalesce((select sum(i.amount) from public.installments i where i.loan = a.id), 0),
  a.deposit,
  a.deposit + coalesce((select sum(e.amount) from public.entries e where e.loan = a.id), 0),
  a.id,
  a.signer,
  coalesce(a.accepted_at, now()),
  a.cancelled_at,
  a.voided_at,
  a.return_closed_at,
  coalesce(a.accepted_at, now())
from public.agreements a
left join public.devices d on d.id = a.device
on conflict (id) do nothing;

insert into public.sale_items(
  shop, sale_id, device_id, description, quantity, unit_price, discount_amount, line_total, device_source, status
)
select
  a.shop,
  a.id,
  a.device,
  coalesce(nullif(trim(coalesce(d.brand, '') || ' ' || d.model), ''), 'Smartphone'),
  1,
  a.price,
  0,
  a.price,
  coalesce(d.source, 'inventory'),
  case
    when a.voided_at is not null then 'voided'
    when a.cancelled_at is not null then 'cancelled'
    when a.return_closed_at is not null then 'returned'
    else 'sold'
  end
from public.agreements a
join public.devices d on d.id = a.device
where not exists (select 1 from public.sale_items si where si.sale_id = a.id);

insert into public.sale_payments(
  shop, sale_id, loan_id, entry_id, kind, payment_mode, amount, ref, reason, posted_at, actor
)
select
  e.shop,
  s.id,
  e.loan,
  e.id,
  case when e.undo is not null then 'reversal' else 'installment' end,
  coalesce(e.payment_mode, 'cash'),
  e.amount,
  e.ref,
  e.reason,
  e.posted,
  e.actor
from public.entries e
join public.sales s on s.agreement_id = e.loan
where not exists (select 1 from public.sale_payments sp where sp.entry_id = e.id)
on conflict (shop, ref) do nothing;

-- Backfill any legacy public.guarantors into canonical public.customers
insert into public.customers(shop, name, phone, consent_at, notes, status)
select g.shop, g.name, g.phone, g.consent_at, 'Migrated guarantor profile (' || g.relation || ')', 'active'
from public.guarantors g
on conflict (shop, phone) do nothing;

-- Backfill legacy public.agreement_guarantors into public.sale_guarantors
insert into public.sale_guarantors(
  shop, sale_id, loan_id, guarantor_customer_id, relationship_type, role_kind,
  accepted_at, acceptance_note, legacy_guarantor_id, created_by, created_at
)
select
  ag.shop,
  s.id,
  ag.loan,
  c.id,
  g.relation,
  'guarantor',
  coalesce(g.consent_at, ag.linked_at, now()),
  g.consent_note,
  g.id,
  ag.linked_by,
  ag.linked_at
from public.agreement_guarantors ag
join public.guarantors g on g.shop = ag.shop and g.id = ag.guarantor
join public.customers c on c.shop = g.shop and c.phone = g.phone
left join public.sales s on s.agreement_id = ag.loan
on conflict do nothing;

-- Keep agreements -> sales/sale_items/devices.lifecycle_status synchronized automatically
create or replace function emilock_private.sync_agreement_to_sale()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_branch text;
  v_desc text;
  v_src text;
  v_total_installments bigint := 0;
  v_paid_entries bigint := 0;
  v_sale_status text := 'active';
  v_item_status text := 'sold';
begin
  select branch,
         coalesce(nullif(trim(coalesce(brand, '') || ' ' || model), ''), model),
         coalesce(source, 'inventory')
  into v_branch, v_desc, v_src
  from public.devices where id = new.device;

  select coalesce(sum(amount), 0) into v_total_installments from public.installments where loan = new.id;
  select coalesce(sum(amount), 0) into v_paid_entries from public.entries where loan = new.id;

  if new.voided_at is not null then
    v_sale_status := 'voided';
    v_item_status := 'voided';
  elsif new.cancelled_at is not null then
    v_sale_status := 'cancelled';
    v_item_status := 'cancelled';
  elsif new.return_closed_at is not null then
    v_sale_status := 'returned';
    v_item_status := 'returned';
  elsif v_total_installments > 0 and v_paid_entries >= v_total_installments then
    v_sale_status := 'completed';
  end if;

  insert into public.sales(
    id, shop, branch, salesperson, customer, sale_type, status,
    subtotal_amount, discount_amount, tax_amount, total_amount, down_payment, paid_amount,
    agreement_id, signer, sold_at, cancelled_at, voided_at, returned_at, created_at
  )
  values (
    new.id, new.shop, coalesce(v_branch, 'Main'), new.actor, new.customer, 'emi', v_sale_status,
    new.price, 0, 0, new.deposit + v_total_installments, new.deposit, new.deposit + v_paid_entries,
    new.id, new.signer, coalesce(new.accepted_at, now()), new.cancelled_at, new.voided_at, new.return_closed_at,
    coalesce(new.accepted_at, now())
  )
  on conflict (agreement_id) do update set
    status = excluded.status,
    total_amount = excluded.total_amount,
    paid_amount = excluded.paid_amount,
    cancelled_at = excluded.cancelled_at,
    voided_at = excluded.voided_at,
    returned_at = excluded.returned_at;

  insert into public.sale_items(
    shop, sale_id, device_id, description, quantity, unit_price, discount_amount, line_total, device_source, status
  )
  select new.shop, s.id, new.device, coalesce(v_desc, 'Smartphone'), 1, new.price, 0, new.price, coalesce(v_src, 'inventory'), v_item_status
  from public.sales s
  where s.agreement_id = new.id
    and not exists (select 1 from public.sale_items si where si.sale_id = s.id and si.device_id = new.device);

  update public.sale_items si
  set status = v_item_status
  from public.sales s
  where si.sale_id = s.id and s.agreement_id = new.id;

  update public.devices
  set lifecycle_status = case
    when archived_at is not null then 'archived'
    when sold then 'sold'
    when returned_at is not null or new.return_closed_at is not null then 'returned'
    else 'available'
  end
  where id = new.device;

  return null;
end $$;
revoke execute on function emilock_private.sync_agreement_to_sale() from public, anon, authenticated;

drop trigger if exists zz_sync_agreement_to_sale on public.agreements;
create trigger zz_sync_agreement_to_sale
  after insert or update on public.agreements
  for each row execute function emilock_private.sync_agreement_to_sale();

-- Keep entries -> sale_payments & sales.paid_amount/status synced automatically
create or replace function emilock_private.sync_entry_to_sale_payment()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales%rowtype;
  v_total_installments bigint := 0;
  v_paid_entries bigint := 0;
begin
  select * into v_sale from public.sales where agreement_id = new.loan;
  if not found then
    return null;
  end if;

  insert into public.sale_payments(
    shop, sale_id, loan_id, entry_id, kind, payment_mode, amount, ref, reason, posted_at, actor
  )
  values (
    new.shop, v_sale.id, new.loan, new.id,
    case when new.undo is not null then 'reversal' else 'installment' end,
    coalesce(new.payment_mode, 'cash'),
    new.amount,
    new.ref,
    new.reason,
    new.posted,
    new.actor
  )
  on conflict (entry_id) do nothing;

  select coalesce(sum(amount), 0) into v_total_installments from public.installments where loan = new.loan;
  select coalesce(sum(amount), 0) into v_paid_entries from public.entries where loan = new.loan;

  update public.sales
  set paid_amount = down_payment + v_paid_entries,
      status = case
        when voided_at is not null then 'voided'
        when cancelled_at is not null then 'cancelled'
        when returned_at is not null then 'returned'
        when v_total_installments > 0 and v_paid_entries >= v_total_installments then 'completed'
        else 'active'
      end
  where id = v_sale.id;

  return null;
end $$;
revoke execute on function emilock_private.sync_entry_to_sale_payment() from public, anon, authenticated;

drop trigger if exists zz_sync_entry_to_sale_payment on public.entries;
create trigger zz_sync_entry_to_sale_payment
  after insert on public.entries
  for each row execute function emilock_private.sync_entry_to_sale_payment();

-- Keep legacy agreement_guarantors writes mirrored into sale_guarantors too
create or replace function emilock_private.sync_legacy_agreement_guarantor()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_g public.guarantors%rowtype;
  v_customer_id uuid;
  v_sale_id uuid;
begin
  if tg_op = 'DELETE' then
    update public.sale_guarantors
    set revoked_at = now()
    where shop = old.shop and loan_id = old.loan and legacy_guarantor_id = old.guarantor and revoked_at is null;
    return null;
  end if;

  select * into v_g from public.guarantors where shop = new.shop and id = new.guarantor;
  if not found then return null; end if;

  insert into public.customers(shop, name, phone, consent_at, notes, status)
  values (v_g.shop, v_g.name, v_g.phone, v_g.consent_at, 'Guarantor profile (' || v_g.relation || ')', 'active')
  on conflict (shop, phone) do nothing;

  select id into v_customer_id from public.customers where shop = v_g.shop and phone = v_g.phone;
  select id into v_sale_id from public.sales where agreement_id = new.loan;

  if v_customer_id is not null then
    insert into public.sale_guarantors(
      shop, sale_id, loan_id, guarantor_customer_id, relationship_type, role_kind,
      accepted_at, acceptance_note, legacy_guarantor_id, created_by, created_at
    )
    values (
      new.shop, v_sale_id, new.loan, v_customer_id, v_g.relation, 'guarantor',
      coalesce(v_g.consent_at, new.linked_at, now()), v_g.consent_note, v_g.id, new.linked_by, new.linked_at
    )
    on conflict do nothing;
  end if;
  return null;
end $$;
revoke execute on function emilock_private.sync_legacy_agreement_guarantor() from public, anon, authenticated;

drop trigger if exists zz_sync_legacy_agreement_guarantor on public.agreement_guarantors;
create trigger zz_sync_legacy_agreement_guarantor
  after insert or delete on public.agreement_guarantors
  for each row execute function emilock_private.sync_legacy_agreement_guarantor();

-- Fix return + device resale checks so returned/resalable phones can be cleanly sold again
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
  has_active_sale boolean;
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
  order by d.sold desc, d.created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('match', 'none');
  end if;

  select (
    exists (
      select 1 from public.agreements a
      where a.shop = p_shop and a.device = existing.id
        and a.voided_at is null and a.return_closed_at is null
    )
    or exists (
      select 1 from public.sale_items si
      where si.shop = p_shop and si.device_id = existing.id and si.status = 'sold'
    )
  ) into has_active_sale;

  if existing.sold or has_active_sale then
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
    'branch', existing.branch,
    'condition', existing.condition,
    'lifecycle_status', existing.lifecycle_status
  );
end $$;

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
  select id into active_loan
  from public.agreements
  where shop = p_shop and device = p_device and voided_at is null and return_closed_at is null
  order by accepted_at desc
  limit 1
  for update;

  if found then
    select * into snap from emilock_private.loan_compliance_snapshot(p_shop, active_loan);
    if snap.balance > 0 then
      raise exception 'Cannot return device while loan balance remains unpaid' using errcode = 'EM110';
    end if;
    if not exists(select 1 from emilock_private.release_receipts where loan=active_loan) and
       (exists(select 1 from public.device_heartbeats where shop=p_shop and loan=active_loan)
        or exists(select 1 from public.agreements where id=active_loan and (enrollment_status in ('verified','device_enrolled') or enrollment_token_issued_at is not null))
        or exists(select 1 from public.device_management_status where loan=active_loan and enrollment_mode='device_owner_dpc')) then
      raise exception 'Confirm management release before recording this return' using errcode='22023';
    end if;
  end if;

  update public.devices
  set returned_at = now(),
      return_reason = trim(p_reason),
      condition = 'returned',
      lifecycle_status = 'returned'
  where shop = p_shop and id = p_device and returned_at is null;
  if not found then raise exception 'Device unavailable' using errcode = '42501'; end if;

  insert into public.inventory_movements(shop, device_id, sale_id, movement_type, quantity, note)
  values (p_shop, p_device, active_loan, 'returned', 1, trim(p_reason));

  perform emilock_private.write_compliance_audit(
    p_shop, active_loan, 'owner', 'inventory.returned', null, null,
    jsonb_build_object('device', p_device, 'reason', trim(p_reason))
  );
end $$;

-- ============================================================================
-- 5. CANONICAL RPCs FOR CUSTOMER, DEVICE, GUARANTOR, CASH/EMI SALES & RETURNS
-- ============================================================================

-- 5A. Upsert / enrich canonical customer profile (owner/cashier AAL2)
create or replace function emilock_private.upsert_customer_profile(
  p_shop uuid,
  p_customer_id uuid default null,
  p_name text default null,
  p_phone text default null,
  p_alt_phone text default null,
  p_email text default null,
  p_address text default null,
  p_occupation text default null,
  p_notes text default null,
  p_photo_path text default null,
  p_signature_path text default null,
  p_status text default 'active'
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := emilock_private.normalize_indian_phone(p_phone);
  v_alt_phone text := case when coalesce(trim(p_alt_phone), '') = '' then null else emilock_private.normalize_indian_phone(p_alt_phone) end;
  v_status text := coalesce(nullif(trim(coalesce(p_status, '')), ''), 'active');
  v_row public.customers%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if v_status not in ('active', 'inactive', 'archived') then
    raise exception 'Invalid customer status' using errcode = '22023';
  end if;
  if coalesce(trim(p_alt_phone), '') <> '' and v_alt_phone is null then
    raise exception 'Enter a valid 10-digit alternative mobile number' using errcode = '22023';
  end if;

  if p_customer_id is not null then
    update public.customers
    set name = coalesce(nullif(trim(coalesce(p_name, '')), ''), name),
        alt_phone = coalesce(v_alt_phone, alt_phone),
        email = coalesce(nullif(trim(coalesce(p_email, '')), ''), email),
        address = coalesce(nullif(trim(coalesce(p_address, '')), ''), address),
        occupation = coalesce(nullif(trim(coalesce(p_occupation, '')), ''), occupation),
        notes = coalesce(nullif(trim(coalesce(p_notes, '')), ''), notes),
        photo_path = coalesce(nullif(trim(coalesce(p_photo_path, '')), ''), photo_path),
        signature_path = coalesce(nullif(trim(coalesce(p_signature_path, '')), ''), signature_path),
        status = v_status,
        archived_at = case when v_status = 'archived' then coalesce(archived_at, now()) else null end
    where shop = p_shop and id = p_customer_id
    returning * into v_row;
    if not found then raise exception 'Customer not found' using errcode = '42501'; end if;
  else
    if coalesce(length(trim(p_name)), 0) not between 1 and 120 or v_phone is null then
      raise exception 'Enter a valid customer name and 10-digit mobile number' using errcode = '22023';
    end if;
    insert into public.customers(
      shop, name, phone, alt_phone, email, address, occupation, notes, photo_path, signature_path, status
    )
    values (
      p_shop, trim(p_name), v_phone, v_alt_phone,
      nullif(trim(coalesce(p_email, '')), ''),
      nullif(trim(coalesce(p_address, '')), ''),
      nullif(trim(coalesce(p_occupation, '')), ''),
      nullif(trim(coalesce(p_notes, '')), ''),
      nullif(trim(coalesce(p_photo_path, '')), ''),
      nullif(trim(coalesce(p_signature_path, '')), ''),
      v_status
    )
    returning * into v_row;
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'phone_tail', v_row.phone_tail,
    'alt_phone_tail', v_row.alt_phone_tail,
    'email', v_row.email,
    'address', v_row.address,
    'occupation', v_row.occupation,
    'notes', v_row.notes,
    'photo_path', v_row.photo_path,
    'signature_path', v_row.signature_path,
    'status', v_row.status
  );
end $$;

create or replace function public.upsert_customer_profile(
  p_shop uuid,
  p_customer_id uuid default null,
  p_name text default null,
  p_phone text default null,
  p_alt_phone text default null,
  p_email text default null,
  p_address text default null,
  p_occupation text default null,
  p_notes text default null,
  p_photo_path text default null,
  p_signature_path text default null,
  p_status text default 'active'
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.upsert_customer_profile(
    p_shop, p_customer_id, p_name, p_phone, p_alt_phone, p_email,
    p_address, p_occupation, p_notes, p_photo_path, p_signature_path, p_status
  );
$$;

-- 5B. Register canonical device (works when inventory enabled OR for direct catalog use)
create or replace function emilock_private.upsert_device_master(
  p_shop uuid,
  p_brand text default null,
  p_model text default null,
  p_serial text default null,
  p_imei1 text default null,
  p_imei2 text default null,
  p_branch text default 'Main',
  p_ram_gb integer default null,
  p_storage_gb integer default null,
  p_color text default null,
  p_purchase_price bigint default null,
  p_down_payment bigint default null,
  p_purchase_date date default null,
  p_warranty_until date default null,
  p_condition text default 'new'
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_serial text := upper(trim(coalesce(p_serial, '')));
  v_imei1 text := nullif(trim(coalesce(p_imei1, '')), '');
  v_imei2 text := nullif(trim(coalesce(p_imei2, '')), '');
  v_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'clerk')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if not exists (select 1 from public.shops where id = p_shop and p_branch = any(branches)) then
    raise exception 'Invalid branch' using errcode = '22023';
  end if;
  if coalesce(length(trim(p_model)), 0) not between 1 and 120 or v_serial !~ '^[A-Z0-9-]{5,50}$' then
    raise exception 'Valid model and serial are required' using errcode = '22023';
  end if;

  insert into public.devices(
    shop, brand, model, serial, imei1, imei2, branch, purchase_price, default_down_payment,
    ram_gb, storage_gb, color, purchase_date, warranty_until, condition, lifecycle_status, source
  )
  values (
    p_shop, nullif(trim(coalesce(p_brand, '')), ''), trim(p_model), v_serial, v_imei1, v_imei2,
    p_branch, p_purchase_price, p_down_payment, p_ram_gb, p_storage_gb,
    nullif(trim(coalesce(p_color, '')), ''), p_purchase_date, p_warranty_until,
    coalesce(nullif(trim(coalesce(p_condition, '')), ''), 'new'), 'available', 'inventory'
  )
  returning id into v_id;

  insert into public.inventory_movements(shop, device_id, movement_type, quantity, note)
  values (p_shop, v_id, 'stock_in', 1, 'Device added to catalog/inventory');

  return v_id;
end $$;

create or replace function public.upsert_device_master(
  p_shop uuid,
  p_brand text default null,
  p_model text default null,
  p_serial text default null,
  p_imei1 text default null,
  p_imei2 text default null,
  p_branch text default 'Main',
  p_ram_gb integer default null,
  p_storage_gb integer default null,
  p_color text default null,
  p_purchase_price bigint default null,
  p_down_payment bigint default null,
  p_purchase_date date default null,
  p_warranty_until date default null,
  p_condition text default 'new'
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.upsert_device_master(
    p_shop, p_brand, p_model, p_serial, p_imei1, p_imei2, p_branch,
    p_ram_gb, p_storage_gb, p_color, p_purchase_price, p_down_payment,
    p_purchase_date, p_warranty_until, p_condition
  );
$$;

-- 5C. Link existing customer (or inline minimal customer) as Reference or Guarantor on a Sale
create or replace function emilock_private.link_sale_guarantor(
  p_shop uuid,
  p_sale_id uuid,
  p_guarantor_customer_id uuid default null,
  p_name text default null,
  p_phone text default null,
  p_relationship_type text default 'Family',
  p_role_kind text default 'guarantor',
  p_accepted boolean default false,
  p_acceptance_note text default null,
  p_signature_path text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales%rowtype;
  v_cust_id uuid := p_guarantor_customer_id;
  v_phone text := case when coalesce(trim(p_phone), '') = '' then null else emilock_private.normalize_indian_phone(p_phone) end;
  v_role text := coalesce(nullif(trim(coalesce(p_role_kind, '')), ''), 'guarantor');
  v_rel text := coalesce(nullif(trim(coalesce(p_relationship_type, '')), ''), 'Family');
  v_note text := coalesce(nullif(trim(coalesce(p_acceptance_note, '')), ''),
    case when v_role = 'guarantor' then 'GUARANTOR-v2: Explicit customer acceptance recorded for this sale.'
         else 'REFERENCE-v1: Contact reference only (no financial obligation).' end);
  v_id uuid;
  v_doc_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if v_role not in ('reference', 'guarantor') then
    raise exception 'Role kind must be reference or guarantor' using errcode = '22023';
  end if;
  if v_role = 'guarantor' and p_accepted is distinct from true then
    raise exception 'Legal guarantor requires explicit acceptance' using errcode = '22023';
  end if;

  select * into v_sale from public.sales where shop = p_shop and id = p_sale_id;
  if not found then raise exception 'Sale not found' using errcode = '42501'; end if;

  if v_cust_id is null then
    if coalesce(length(trim(p_name)), 0) not between 1 and 120 or v_phone is null then
      raise exception 'Select an existing customer or enter full name and 10-digit mobile' using errcode = '22023';
    end if;
    select id into v_cust_id from public.customers where shop = p_shop and phone = v_phone;
    if v_cust_id is null then
      insert into public.customers(shop, name, phone, status)
      values (p_shop, trim(p_name), v_phone, 'active')
      returning id into v_cust_id;
    end if;
  else
    perform 1 from public.customers where shop = p_shop and id = v_cust_id;
    if not found then raise exception 'Guarantor customer unavailable' using errcode = '42501'; end if;
  end if;

  if v_cust_id = v_sale.customer then
    raise exception 'Buyer cannot be their own guarantor on the same sale' using errcode = '22023';
  end if;

  insert into public.sale_guarantors(
    shop, sale_id, loan_id, guarantor_customer_id, relationship_type, role_kind,
    accepted_at, acceptance_note, signature_path
  )
  values (
    p_shop, v_sale.id, v_sale.agreement_id, v_cust_id, v_rel, v_role,
    case when v_role = 'guarantor' then now() else null end,
    v_note,
    nullif(trim(coalesce(p_signature_path, '')), '')
  )
  returning id into v_id;

  if v_role = 'guarantor' then
    insert into public.sale_documents(
      shop, sale_id, loan_id, sale_guarantor_id, customer_id, doc_kind, payload, sha256_hex
    )
    values (
      p_shop, v_sale.id, v_sale.agreement_id, v_id, v_cust_id, 'guarantor_acceptance',
      jsonb_build_object(
        'sale_id', v_sale.id,
        'guarantor_customer_id', v_cust_id,
        'relationship_type', v_rel,
        'acceptance_note', v_note,
        'signature_path', p_signature_path
      ),
      encode(pg_catalog.sha256(convert_to(v_id::text || ':' || v_cust_id::text || ':' || v_note, 'UTF8')), 'hex')
    )
    returning id into v_doc_id;

    update public.sale_guarantors set acceptance_document_id = v_doc_id where id = v_id;
  end if;

  return v_id;
end $$;

create or replace function public.link_sale_guarantor(
  p_shop uuid,
  p_sale_id uuid,
  p_guarantor_customer_id uuid default null,
  p_name text default null,
  p_phone text default null,
  p_relationship_type text default 'Family',
  p_role_kind text default 'guarantor',
  p_accepted boolean default false,
  p_acceptance_note text default null,
  p_signature_path text default null
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.link_sale_guarantor(
    p_shop, p_sale_id, p_guarantor_customer_id, p_name, p_phone,
    p_relationship_type, p_role_kind, p_accepted, p_acceptance_note, p_signature_path
  );
$$;

create or replace function emilock_private.revoke_sale_guarantor(
  p_shop uuid,
  p_sale_guarantor_id uuid
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.sale_guarantors
  set revoked_at = now()
  where shop = p_shop and id = p_sale_guarantor_id and revoked_at is null;
  if not found then raise exception 'Guarantor relationship not found' using errcode = '22023'; end if;
end $$;

create or replace function public.revoke_sale_guarantor(
  p_shop uuid,
  p_sale_guarantor_id uuid
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.revoke_sale_guarantor(p_shop, p_sale_guarantor_id);
$$;

-- 5D. Canonical Cash OR EMI Sale completion (Cash sales do NOT force agreements/installments)
create or replace function emilock_private.complete_retail_sale(
  p_shop uuid,
  p_sale_type text, -- 'cash' | 'emi'
  p_customer_id uuid,
  p_customer_mode text, -- 'existing' | 'update_profile' | 'new'
  p_customer_name text,
  p_customer_phone text,
  p_customer_alt_phone text default null,
  p_customer_email text default null,
  p_customer_address text default null,
  p_customer_occupation text default null,
  p_customer_notes text default null,
  p_device_source text default 'inventory',
  p_device_id uuid default null,
  p_brand text default null,
  p_model text default null,
  p_serial text default null,
  p_imei1 text default null,
  p_imei2 text default null,
  p_branch text default 'Main',
  p_ram_gb integer default null,
  p_storage_gb integer default null,
  p_color text default null,
  p_imei_override_reason text default null,
  p_price bigint default 0,
  p_discount bigint default 0,
  p_tax bigint default 0,
  p_deposit bigint default 0,
  p_initial_payment bigint default 0,
  p_initial_payment_mode text default 'cash',
  p_initial_payment_ref text default null,
  p_fee bigint default 0,
  p_bps int default 0,
  p_months int default 6,
  p_method text default 'Flat',
  p_first_due date default current_date,
  p_signer text default null,
  p_enrollment_status text default 'pending_scan',
  p_enrollment_note text default null,
  p_issue_token boolean default false,
  p_enrollment_reference text default null,
  p_guarantor jsonb default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_sale_type text := lower(trim(coalesce(p_sale_type, 'emi')));
  v_inv_enabled boolean := true;
  v_cust_res jsonb;
  v_customer_id uuid;
  v_customer_name text;
  v_device_id uuid;
  v_device_source text := coalesce(nullif(trim(coalesce(p_device_source, '')), ''), 'inventory');
  v_serial text := nullif(upper(trim(coalesce(p_serial, ''))), '');
  v_imei1 text := nullif(trim(coalesce(p_imei1, '')), '');
  v_imei2 text := nullif(trim(coalesce(p_imei2, '')), '');
  v_existing_dev public.devices%rowtype;
  v_net_price bigint := greatest(0, coalesce(p_price, 0) - coalesce(p_discount, 0) + coalesce(p_tax, 0));
  v_signer text;
  v_sale_id uuid;
  v_agreement_id uuid := null;
  v_enroll_token text := null;
  v_emi_res jsonb;
  v_paid_init bigint := greatest(0, coalesce(p_initial_payment, 0));
  v_mode text := coalesce(nullif(trim(coalesce(p_initial_payment_mode, '')), ''), 'cash');
  v_pay_ref text := upper(trim(coalesce(p_initial_payment_ref, '')));
  v_sale_status text := 'completed';
  v_invoice_payload jsonb;
  v_guarantor_id uuid := null;
  v_phone text;
  v_was_returned boolean := false;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if v_sale_type not in ('cash', 'emi') then
    raise exception 'Sale type must be cash or emi' using errcode = '22023';
  end if;
  if coalesce(p_price, 0) <= 0 or coalesce(p_discount, 0) < 0 or coalesce(p_tax, 0) < 0 or v_net_price <= 0 then
    raise exception 'Invalid sale price, discount, or tax' using errcode = '22023';
  end if;
  if v_mode not in ('cash', 'upi', 'bank_transfer', 'razorpay', 'card', 'other') then
    raise exception 'Invalid payment mode' using errcode = '22023';
  end if;

  select coalesce(inventory_integration_enabled, true) into v_inv_enabled
  from public.shops where id = p_shop;

  -- Optional inventory check: when disabled, allow ad_hoc_sale even without pre-existing stock
  if v_sale_type = 'emi' then
    -- Enrich optional customer fields first if updating/creating
    if p_customer_mode in ('existing', 'update_profile') and p_customer_id is not null then
      if coalesce(trim(p_customer_alt_phone), '') <> '' or coalesce(trim(p_customer_occupation), '') <> '' then
        perform emilock_private.upsert_customer_profile(
          p_shop, p_customer_id, p_customer_name, null, p_customer_alt_phone,
          p_customer_email, p_customer_address, p_customer_occupation, p_customer_notes
        );
      end if;
      select name into v_signer from public.customers where shop = p_shop and id = p_customer_id;
    else
      v_signer := trim(coalesce(p_signer, p_customer_name));
    end if;

    -- Allow resalable returned devices to be re-sold safely via EMI
    if p_device_id is not null then
      select * into v_existing_dev from public.devices where shop = p_shop and id = p_device_id;
      if found and v_existing_dev.returned_at is not null and not v_existing_dev.sold then
        v_was_returned := true;
        update public.devices set returned_at = null, return_reason = null where id = v_existing_dev.id;
      end if;
    end if;

    v_emi_res := emilock_private.complete_new_sale(
      p_shop, p_customer_id, p_customer_mode, p_customer_name, p_customer_phone,
      p_customer_email, p_customer_address, p_customer_notes, v_device_source, p_device_id,
      p_brand, p_model, p_serial, p_imei1, p_imei2, p_branch, p_imei_override_reason,
      v_net_price, p_deposit, p_fee, p_bps, p_months, p_method, p_first_due,
      coalesce(nullif(trim(coalesce(p_signer, '')), ''), v_signer),
      p_enrollment_status, p_enrollment_note, p_issue_token, p_enrollment_reference
    );

    v_agreement_id := (v_emi_res->>'agreement_id')::uuid;
    v_customer_id := (v_emi_res->>'customer_id')::uuid;
    v_device_id := (v_emi_res->>'device_id')::uuid;
    v_device_source := v_emi_res->>'device_source';
    v_enroll_token := v_emi_res->>'enrollment_token';
    v_sale_id := v_agreement_id;

    -- Update extra customer / device / sale discount/tax/salesperson fields
    if p_customer_mode = 'new' and (coalesce(trim(p_customer_alt_phone), '') <> '' or coalesce(trim(p_customer_occupation), '') <> '') then
      perform emilock_private.upsert_customer_profile(
        p_shop, v_customer_id, null, null, p_customer_alt_phone,
        p_customer_email, p_customer_address, p_customer_occupation, p_customer_notes
      );
    end if;

    update public.devices
    set ram_gb = coalesce(p_ram_gb, ram_gb),
        storage_gb = coalesce(p_storage_gb, storage_gb),
        color = coalesce(nullif(trim(coalesce(p_color, '')), ''), color),
        lifecycle_status = 'sold'
    where id = v_device_id;

    update public.sales
    set subtotal_amount = p_price,
        discount_amount = coalesce(p_discount, 0),
        tax_amount = coalesce(p_tax, 0)
    where id = v_sale_id;

    insert into public.inventory_movements(shop, device_id, sale_id, movement_type, quantity, note)
    values (
      p_shop, v_device_id, v_sale_id,
      case when v_was_returned then 'resold' else 'sold' end,
      -1,
      case when v_inv_enabled then 'EMI sale' else 'EMI sale (inventory disabled)' end
    );
  else
    -- CASH SALE PATH: NO financing agreement / NO installments row required!
    if p_customer_mode in ('existing', 'update_profile') and p_customer_id is not null then
      select id, name into v_customer_id, v_customer_name from public.customers where shop = p_shop and id = p_customer_id;
      if not found then raise exception 'Selected customer unavailable' using errcode = '42501'; end if;
      if p_customer_mode = 'update_profile' then
        perform emilock_private.upsert_customer_profile(
          p_shop, v_customer_id, null, null, p_customer_alt_phone,
          p_customer_email, p_customer_address, p_customer_occupation, p_customer_notes
        );
      end if;
    else
      v_cust_res := emilock_private.upsert_customer_profile(
        p_shop, null, p_customer_name, p_customer_phone, p_customer_alt_phone,
        p_customer_email, p_customer_address, p_customer_occupation, p_customer_notes
      );
      v_customer_id := (v_cust_res->>'id')::uuid;
      v_customer_name := v_cust_res->>'name';
    end if;

    if v_device_source = 'inventory' and p_device_id is not null then
      select * into v_existing_dev from public.devices where shop = p_shop and id = p_device_id for update;
      if not found or v_existing_dev.sold then
        raise exception 'Selected inventory device is unavailable or already sold' using errcode = '23505';
      end if;
      v_was_returned := v_existing_dev.returned_at is not null;
      v_device_id := v_existing_dev.id;
    else
      v_device_source := 'ad_hoc_sale';
      if not exists (select 1 from public.shops where id = p_shop and p_branch = any(branches)) then
        raise exception 'Select a valid shop branch' using errcode = '22023';
      end if;
      if coalesce(length(trim(p_model)), 0) not between 1 and 120
         or v_serial is null or v_serial !~ '^[A-Z0-9-]{5,50}$'
         or (v_imei1 is not null and v_imei1 !~ '^[0-9]{15}$')
         or (v_imei2 is not null and v_imei2 !~ '^[0-9]{15}$')
         or (v_imei1 is not null and v_imei2 is not null and v_imei1 = v_imei2) then
        raise exception 'Invalid device model, serial, or IMEI format' using errcode = '22023';
      end if;
      select * into v_existing_dev
      from public.devices d
      where d.shop = p_shop and (
        upper(d.serial) = v_serial
        or (v_imei1 is not null and (d.imei1 = v_imei1 or d.imei2 = v_imei1))
        or (v_imei2 is not null and (d.imei1 = v_imei2 or d.imei2 = v_imei2))
      )
      limit 1;
      if found then
        if v_existing_dev.sold or exists (
          select 1 from public.sale_items si where si.shop = p_shop and si.device_id = v_existing_dev.id and si.status = 'sold'
        ) then
          raise exception 'Device already sold in an active sale' using errcode = '23505';
        end if;
        v_was_returned := v_existing_dev.returned_at is not null;
        v_device_id := v_existing_dev.id;
        v_device_source := 'inventory';
      else
        insert into public.devices(
          shop, brand, model, serial, imei1, imei2, branch, source,
          ram_gb, storage_gb, color, lifecycle_status
        )
        values (
          p_shop, nullif(trim(coalesce(p_brand, '')), ''), trim(p_model), v_serial,
          v_imei1, v_imei2, p_branch, 'ad_hoc_sale',
          p_ram_gb, p_storage_gb, nullif(trim(coalesce(p_color, '')), ''), 'sold'
        )
        returning id into v_device_id;
      end if;
    end if;

    update public.devices
    set sold = true,
        returned_at = null,
        return_reason = null,
        lifecycle_status = 'sold',
        ram_gb = coalesce(p_ram_gb, ram_gb),
        storage_gb = coalesce(p_storage_gb, storage_gb),
        color = coalesce(nullif(trim(coalesce(p_color, '')), ''), color)
    where id = v_device_id;

    if v_paid_init > v_net_price then
      raise exception 'Initial payment cannot exceed total sale amount' using errcode = '22023';
    end if;
    v_sale_status := case when v_paid_init >= v_net_price then 'completed' else 'active' end;

    insert into public.sales(
      shop, branch, salesperson, customer, sale_type, status,
      subtotal_amount, discount_amount, tax_amount, total_amount, down_payment, paid_amount,
      agreement_id, signer
    )
    values (
      p_shop, p_branch, auth.uid(), v_customer_id, 'cash', v_sale_status,
      p_price, coalesce(p_discount, 0), coalesce(p_tax, 0), v_net_price, v_paid_init, v_paid_init,
      null, coalesce(nullif(trim(coalesce(p_signer, '')), ''), v_customer_name)
    )
    returning id into v_sale_id;

    insert into public.sale_items(
      shop, sale_id, device_id, description, quantity, unit_price, discount_amount, line_total, device_source, status
    )
    select
      p_shop, v_sale_id, d.id,
      coalesce(nullif(trim(coalesce(d.brand, '') || ' ' || d.model), ''), d.model),
      1, p_price, coalesce(p_discount, 0), v_net_price, v_device_source, 'sold'
    from public.devices d where d.id = v_device_id;

    if v_paid_init > 0 then
      if v_pay_ref = '' then
        v_pay_ref := 'CASH-' || upper(substr(replace(v_sale_id::text, '-', ''), 1, 8));
      end if;
      insert into public.sale_payments(
        shop, sale_id, loan_id, kind, payment_mode, amount, ref, reason
      )
      values (
        p_shop, v_sale_id, null,
        case when v_paid_init >= v_net_price then 'full_settlement' else 'partial' end,
        v_mode, v_paid_init, v_pay_ref, 'Initial cash sale payment'
      );
    end if;

    v_invoice_payload := jsonb_build_object(
      'sale_id', v_sale_id,
      'sale_type', 'cash',
      'customer_id', v_customer_id,
      'device_id', v_device_id,
      'subtotal', p_price,
      'discount', coalesce(p_discount, 0),
      'tax', coalesce(p_tax, 0),
      'total', v_net_price,
      'paid', v_paid_init
    );
    insert into public.sale_documents(
      shop, sale_id, customer_id, doc_kind, payload, sha256_hex
    )
    values (
      p_shop, v_sale_id, v_customer_id, 'invoice', v_invoice_payload,
      encode(pg_catalog.sha256(convert_to(v_invoice_payload::text, 'UTF8')), 'hex')
    );

    insert into public.inventory_movements(shop, device_id, sale_id, movement_type, quantity, note)
    values (
      p_shop, v_device_id, v_sale_id,
      case when v_was_returned then 'resold' else 'sold' end,
      -1,
      case when v_inv_enabled then 'Cash sale' else 'Cash sale (inventory disabled)' end
    );
  end if;

  -- Optional reference or legal guarantor linking inside the same atomic transaction
  if p_guarantor is not null and jsonb_typeof(p_guarantor) = 'object' and (
    p_guarantor->>'customer_id' is not null or coalesce(trim(p_guarantor->>'phone'), '') <> ''
  ) then
    v_guarantor_id := emilock_private.link_sale_guarantor(
      p_shop,
      v_sale_id,
      nullif(p_guarantor->>'customer_id', '')::uuid,
      p_guarantor->>'name',
      p_guarantor->>'phone',
      coalesce(p_guarantor->>'relationship_type', 'Family'),
      coalesce(p_guarantor->>'role_kind', 'guarantor'),
      coalesce((p_guarantor->>'accepted')::boolean, false),
      p_guarantor->>'acceptance_note',
      p_guarantor->>'signature_path'
    );
  end if;

  return jsonb_build_object(
    'sale_id', v_sale_id,
    'sale_type', v_sale_type,
    'agreement_id', v_agreement_id,
    'customer_id', v_customer_id,
    'device_id', v_device_id,
    'device_source', v_device_source,
    'sale_guarantor_id', v_guarantor_id,
    'enrollment_status', case when v_sale_type = 'emi' then p_enrollment_status else 'not_applicable' end,
    'enrollment_token', v_enroll_token
  );
end $$;

create or replace function public.complete_retail_sale(
  p_shop uuid,
  p_sale_type text,
  p_customer_id uuid,
  p_customer_mode text,
  p_customer_name text,
  p_customer_phone text,
  p_customer_alt_phone text default null,
  p_customer_email text default null,
  p_customer_address text default null,
  p_customer_occupation text default null,
  p_customer_notes text default null,
  p_device_source text default 'inventory',
  p_device_id uuid default null,
  p_brand text default null,
  p_model text default null,
  p_serial text default null,
  p_imei1 text default null,
  p_imei2 text default null,
  p_branch text default 'Main',
  p_ram_gb integer default null,
  p_storage_gb integer default null,
  p_color text default null,
  p_imei_override_reason text default null,
  p_price bigint default 0,
  p_discount bigint default 0,
  p_tax bigint default 0,
  p_deposit bigint default 0,
  p_initial_payment bigint default 0,
  p_initial_payment_mode text default 'cash',
  p_initial_payment_ref text default null,
  p_fee bigint default 0,
  p_bps int default 0,
  p_months int default 6,
  p_method text default 'Flat',
  p_first_due date default current_date,
  p_signer text default null,
  p_enrollment_status text default 'pending_scan',
  p_enrollment_note text default null,
  p_issue_token boolean default false,
  p_enrollment_reference text default null,
  p_guarantor jsonb default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.complete_retail_sale(
    p_shop, p_sale_type, p_customer_id, p_customer_mode, p_customer_name, p_customer_phone,
    p_customer_alt_phone, p_customer_email, p_customer_address, p_customer_occupation,
    p_customer_notes, p_device_source, p_device_id, p_brand, p_model, p_serial, p_imei1,
    p_imei2, p_branch, p_ram_gb, p_storage_gb, p_color, p_imei_override_reason,
    p_price, p_discount, p_tax, p_deposit, p_initial_payment, p_initial_payment_mode,
    p_initial_payment_ref, p_fee, p_bps, p_months, p_method, p_first_due, p_signer,
    p_enrollment_status, p_enrollment_note, p_issue_token, p_enrollment_reference, p_guarantor
  );
$$;

-- 5E. Unified payment / reversal posting for Cash or EMI sales
create or replace function emilock_private.post_sale_payment(
  p_shop uuid,
  p_sale_id uuid,
  p_amount bigint,
  p_ref text,
  p_mode text default 'cash',
  p_undo_payment_id uuid default null,
  p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_sale public.sales%rowtype;
  v_ref text := upper(trim(coalesce(p_ref, '')));
  v_mode text := coalesce(nullif(trim(coalesce(p_mode, '')), ''), 'cash');
  v_orig public.sale_payments%rowtype;
  v_new_id uuid;
  v_entry_id uuid;
  v_outstanding bigint;
  v_paid_now bigint;
begin
  select role into v_role from public.members where shop = p_shop and actor = auth.uid();
  if (auth.jwt()->>'aal') is distinct from 'aal2' or v_role not in ('owner', 'cashier') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if v_mode not in ('cash', 'upi', 'bank_transfer', 'razorpay', 'card', 'other') then
    raise exception 'Invalid payment mode' using errcode = '22023';
  end if;
  if v_ref = '' then
    raise exception 'Payment reference is required' using errcode = '22023';
  end if;

  select * into v_sale from public.sales where shop = p_shop and id = p_sale_id for update;
  if not found or v_sale.voided_at is not null or v_sale.cancelled_at is not null then
    raise exception 'Sale unavailable' using errcode = '42501';
  end if;

  if v_sale.agreement_id is not null then
    -- Delegate to immutable EMI entries ledger; sync trigger keeps sale_payments & sales synced
    if p_undo_payment_id is not null then
      if v_role <> 'owner' then raise exception 'Only owner may reverse payments' using errcode = '42501'; end if;
      select * into v_orig from public.sale_payments where shop = p_shop and sale_id = v_sale.id and id = p_undo_payment_id;
      if not found or v_orig.entry_id is null then raise exception 'Original entry not found' using errcode = '22023'; end if;
      insert into public.entries(shop, loan, ref, amount, undo, reason, payment_mode)
      values (p_shop, v_sale.agreement_id, v_ref, -v_orig.amount, v_orig.entry_id, trim(coalesce(p_reason, 'Reversal')), v_orig.payment_mode)
      returning id into v_entry_id;
      select id into v_new_id from public.sale_payments where entry_id = v_entry_id;
      return v_new_id;
    else
      v_entry_id := emilock_private.post_payment(p_shop, v_sale.agreement_id, p_amount, v_ref,
        case when v_mode in ('cash', 'upi', 'bank_transfer') then v_mode else 'cash' end);
      select id into v_new_id from public.sale_payments where entry_id = v_entry_id;
      return v_new_id;
    end if;
  end if;

  -- Cash sale payment / reversal
  if p_undo_payment_id is not null then
    if v_role <> 'owner' then raise exception 'Only owner may reverse payments' using errcode = '42501'; end if;
    if coalesce(length(trim(p_reason)), 0) < 3 then
      raise exception 'Reversal reason is required' using errcode = '22023';
    end if;
    select * into v_orig from public.sale_payments
    where shop = p_shop and sale_id = v_sale.id and id = p_undo_payment_id and undo_payment_id is null;
    if not found or p_amount <> -v_orig.amount then
      raise exception 'Invalid payment reversal' using errcode = '22023';
    end if;
    insert into public.sale_payments(
      shop, sale_id, kind, payment_mode, amount, ref, undo_payment_id, reason
    )
    values (
      p_shop, v_sale.id, 'reversal', v_orig.payment_mode, -v_orig.amount, v_ref, v_orig.id, trim(p_reason)
    )
    returning id into v_new_id;
  else
    v_outstanding := greatest(0, v_sale.total_amount - v_sale.paid_amount);
    if p_amount <= 0 or p_amount > v_outstanding then
      raise exception 'Payment amount exceeds remaining balance' using errcode = '22023';
    end if;
    insert into public.sale_payments(
      shop, sale_id, kind, payment_mode, amount, ref, reason
    )
    values (
      p_shop, v_sale.id,
      case when p_amount = v_outstanding then 'full_settlement' else 'partial' end,
      v_mode, p_amount, v_ref, nullif(trim(coalesce(p_reason, '')), '')
    )
    returning id into v_new_id;
  end if;

  select coalesce(sum(amount), 0) into v_paid_now from public.sale_payments where sale_id = v_sale.id;
  update public.sales
  set paid_amount = greatest(0, v_paid_now),
      status = case when greatest(0, v_paid_now) >= total_amount then 'completed' else 'active' end
  where id = v_sale.id;

  return v_new_id;
end $$;

create or replace function public.post_sale_payment(
  p_shop uuid,
  p_sale_id uuid,
  p_amount bigint,
  p_ref text,
  p_mode text default 'cash',
  p_undo_payment_id uuid default null,
  p_reason text default null
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.post_sale_payment(p_shop, p_sale_id, p_amount, p_ref, p_mode, p_undo_payment_id, p_reason);
$$;

-- 5F. Cash/Retail Sale Return (frees resalable phone while preserving sale, payments & documents)
create or replace function emilock_private.return_cash_sale(
  p_shop uuid,
  p_sale_id uuid,
  p_condition text default 'resalable',
  p_reason text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_sale public.sales%rowtype;
  v_cond text := coalesce(nullif(trim(coalesce(p_condition, '')), ''), 'resalable');
  v_reason text := trim(coalesce(p_reason, ''));
  v_device_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if v_cond not in ('resalable', 'damaged', 'defective') or length(v_reason) < 3 then
    raise exception 'Valid return condition and reason are required' using errcode = '22023';
  end if;

  select * into v_sale from public.sales where shop = p_shop and id = p_sale_id and agreement_id is null for update;
  if not found or v_sale.returned_at is not null or v_sale.voided_at is not null then
    raise exception 'Cash sale unavailable for return' using errcode = '42501';
  end if;

  update public.sales set status = 'returned', returned_at = now() where id = v_sale.id;
  update public.sale_items set status = 'returned' where sale_id = v_sale.id and status = 'sold';

  for v_device_id in select device_id from public.sale_items where sale_id = v_sale.id and device_id is not null loop
    update public.devices
    set sold = case when v_cond = 'resalable' then false else true end,
        returned_at = now(),
        return_reason = v_reason,
        condition = case when v_cond = 'damaged' then 'damaged' else 'returned' end,
        lifecycle_status = case when v_cond = 'resalable' then 'returned' else 'retired' end
    where shop = p_shop and id = v_device_id;

    insert into public.inventory_movements(shop, device_id, sale_id, movement_type, quantity, note)
    values (p_shop, v_device_id, v_sale.id, 'returned', 1, v_reason);
  end loop;
end $$;

create or replace function public.return_cash_sale(
  p_shop uuid,
  p_sale_id uuid,
  p_condition text default 'resalable',
  p_reason text default null
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.return_cash_sale(p_shop, p_sale_id, p_condition, p_reason);
$$;

-- 5G. Update retail_snapshot additively with canonical retail keys + enriched customer/device columns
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
      select id, name, phone_tail as phone, alt_phone_tail, archived_at, email, address,
             occupation, notes, photo_path, signature_path, status, consent_at, created_at
      from public.customers where shop = p_shop order by consent_at desc, name
    ) x), '[]'),
    'devices', coalesce((select jsonb_agg(x) from (
      select id, brand, model, serial_tail as serial, archived_at, imei1_tail, imei2_tail,
             branch, sold, source, ram_gb, storage_gb, color, purchase_date, warranty_until,
             condition, lifecycle_status, photo_paths, returned_at, return_reason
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
    ) x), '[]'),
    'sales', coalesce((select jsonb_agg(x) from (
      select s.*, c.name as customer_name, c.phone_tail as customer_phone,
        coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', si.id, 'device_id', si.device_id, 'description', si.description,
            'quantity', si.quantity, 'unit_price', si.unit_price, 'discount_amount', si.discount_amount,
            'line_total', si.line_total, 'device_source', si.device_source, 'status', si.status,
            'serial', d.serial_tail, 'model', d.model, 'brand', d.brand
          ) order by si.created_at)
          from public.sale_items si
          left join public.devices d on d.id = si.device_id
          where si.sale_id = s.id
        ), '[]') as items,
        coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', sg.id, 'guarantor_customer_id', sg.guarantor_customer_id,
            'guarantor_name', gc.name, 'guarantor_phone', gc.phone_tail,
            'relationship_type', sg.relationship_type, 'role_kind', sg.role_kind,
            'accepted_at', sg.accepted_at, 'acceptance_note', sg.acceptance_note,
            'acceptance_document_id', sg.acceptance_document_id, 'signature_path', sg.signature_path
          ) order by sg.created_at)
          from public.sale_guarantors sg
          join public.customers gc on gc.id = sg.guarantor_customer_id
          where sg.sale_id = s.id and sg.revoked_at is null
        ), '[]') as guarantors
      from public.sales s
      join public.customers c on c.id = s.customer
      where s.shop = p_shop and s.voided_at is null
      order by s.sold_at desc
    ) x), '[]'),
    'sale_payments', coalesce((select jsonb_agg(x) from (
      select sp.*, (sp.posted_at at time zone 'Asia/Kolkata')::date as day
      from public.sale_payments sp
      join public.sales s on s.id = sp.sale_id
      where sp.shop = p_shop and s.voided_at is null
      order by sp.posted_at desc
    ) x), '[]'),
    'sale_guarantors', coalesce((select jsonb_agg(x) from (
      select sg.*, gc.name as guarantor_name, gc.phone_tail as guarantor_phone,
             bc.name as buyer_name, s.sale_type, s.sold_at
      from public.sale_guarantors sg
      join public.customers gc on gc.id = sg.guarantor_customer_id
      join public.sales s on s.id = sg.sale_id
      join public.customers bc on bc.id = s.customer
      where sg.shop = p_shop and sg.revoked_at is null
      order by sg.created_at desc
    ) x), '[]'),
    'inventory_movements', coalesce((select jsonb_agg(x) from (
      select im.*, d.model, d.serial_tail
      from public.inventory_movements im
      join public.devices d on d.id = im.device_id
      where im.shop = p_shop
      order by im.created_at desc
      limit 200
    ) x), '[]')
  );
end $$;

-- Execute grants on new public & private functions cleanly
revoke all on function
  emilock_private.upsert_customer_profile(uuid, uuid, text, text, text, text, text, text, text, text, text, text),
  public.upsert_customer_profile(uuid, uuid, text, text, text, text, text, text, text, text, text, text),
  emilock_private.upsert_device_master(uuid, text, text, text, text, text, text, integer, integer, text, bigint, bigint, date, date, text),
  public.upsert_device_master(uuid, text, text, text, text, text, text, integer, integer, text, bigint, bigint, date, date, text),
  emilock_private.link_sale_guarantor(uuid, uuid, uuid, text, text, text, text, boolean, text, text),
  public.link_sale_guarantor(uuid, uuid, uuid, text, text, text, text, boolean, text, text),
  emilock_private.revoke_sale_guarantor(uuid, uuid),
  public.revoke_sale_guarantor(uuid, uuid),
  emilock_private.complete_retail_sale(uuid, text, uuid, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, integer, integer, text, text, bigint, bigint, bigint, bigint, bigint, text, text, bigint, int, int, text, date, text, text, text, boolean, text, jsonb),
  public.complete_retail_sale(uuid, text, uuid, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, integer, integer, text, text, bigint, bigint, bigint, bigint, bigint, text, text, bigint, int, int, text, date, text, text, text, boolean, text, jsonb),
  emilock_private.post_sale_payment(uuid, uuid, bigint, text, text, uuid, text),
  public.post_sale_payment(uuid, uuid, bigint, text, text, uuid, text),
  emilock_private.return_cash_sale(uuid, uuid, text, text),
  public.return_cash_sale(uuid, uuid, text, text),
  public.retail_snapshot(uuid)
from public, anon, authenticated;

grant execute on function
  emilock_private.upsert_customer_profile(uuid, uuid, text, text, text, text, text, text, text, text, text, text),
  public.upsert_customer_profile(uuid, uuid, text, text, text, text, text, text, text, text, text, text),
  emilock_private.upsert_device_master(uuid, text, text, text, text, text, text, integer, integer, text, bigint, bigint, date, date, text),
  public.upsert_device_master(uuid, text, text, text, text, text, text, integer, integer, text, bigint, bigint, date, date, text),
  emilock_private.link_sale_guarantor(uuid, uuid, uuid, text, text, text, text, boolean, text, text),
  public.link_sale_guarantor(uuid, uuid, uuid, text, text, text, text, boolean, text, text),
  emilock_private.revoke_sale_guarantor(uuid, uuid),
  public.revoke_sale_guarantor(uuid, uuid),
  emilock_private.complete_retail_sale(uuid, text, uuid, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, integer, integer, text, text, bigint, bigint, bigint, bigint, bigint, text, text, bigint, int, int, text, date, text, text, text, boolean, text, jsonb),
  public.complete_retail_sale(uuid, text, uuid, text, text, text, text, text, text, text, text, text, uuid, text, text, text, text, text, text, integer, integer, text, text, bigint, bigint, bigint, bigint, bigint, text, text, bigint, int, int, text, date, text, text, text, boolean, text, jsonb),
  emilock_private.post_sale_payment(uuid, uuid, bigint, text, text, uuid, text),
  public.post_sale_payment(uuid, uuid, bigint, text, text, uuid, text),
  emilock_private.return_cash_sale(uuid, uuid, text, text),
  public.return_cash_sale(uuid, uuid, text, text),
  public.retail_snapshot(uuid)
to authenticated;
