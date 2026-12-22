-- Guarantors & Guarantor Portal Dashboard
-- Allows shops to record a consenting guarantor per agreement, fetch all devices linked
-- to a guarantor, and invite a verified guarantor account to a read-only repayment dashboard.
-- Strictly preserves column masking (no raw phone/serial/IMEI exposure) and RBI-2026 consent rules.

create table if not exists public.guarantors (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops(id),
  name text not null check (length(trim(name)) between 1 and 120),
  phone text not null check (phone ~ '^[0-9]{10}$'),
  phone_tail text generated always as (right(phone, 4)) stored,
  relation text not null default 'Friend / Family' check (length(trim(relation)) between 1 and 60),
  consent_at timestamptz not null default now(),
  consent_note text not null default 'GUARANTOR-v1: Explicit consent recorded to be linked as guarantor and view repayment status.',
  created_at timestamptz not null default now(),
  unique (shop, id),
  unique (shop, phone)
);

create table if not exists public.agreement_guarantors (
  shop uuid not null,
  loan uuid not null,
  guarantor uuid not null,
  linked_by uuid default auth.uid(),
  linked_at timestamptz not null default now(),
  primary key (shop, loan),
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, guarantor) references public.guarantors(shop, id)
);
create index if not exists agreement_guarantors_by_guarantor
  on public.agreement_guarantors(shop, guarantor);

create table if not exists emilock_private.guarantor_accounts (
  shop uuid not null,
  guarantor uuid not null,
  account uuid not null references auth.users(id) on delete cascade,
  linked_by uuid not null,
  linked_at timestamptz not null default now(),
  primary key (shop, guarantor),
  unique (shop, account),
  foreign key (shop, guarantor) references public.guarantors(shop, id)
);

create table if not exists emilock_private.guarantor_access_invites (
  shop uuid not null,
  guarantor uuid not null,
  email text not null,
  expires_at timestamptz not null default now() + interval '1 day',
  primary key (shop, guarantor),
  unique (shop, email),
  foreign key (shop, guarantor) references public.guarantors(shop, id)
);

alter table public.guarantors enable row level security;
alter table public.agreement_guarantors enable row level security;
alter table emilock_private.guarantor_accounts enable row level security;
alter table emilock_private.guarantor_access_invites enable row level security;

revoke all on public.guarantors, public.agreement_guarantors,
  emilock_private.guarantor_accounts, emilock_private.guarantor_access_invites
  from public, anon, authenticated;

-- Never expose raw guarantor phone numbers over the Data API; expose phone_tail only.
grant select(shop, id, name, phone_tail, relation, consent_at, consent_note, created_at)
  on public.guarantors to authenticated;
grant select on public.agreement_guarantors to authenticated;

drop policy if exists read_guarantors on public.guarantors;
create policy read_guarantors on public.guarantors for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

drop policy if exists read_agreement_guarantors on public.agreement_guarantors;
create policy read_agreement_guarantors on public.agreement_guarantors for select to authenticated
  using (shop in (select shop from public.members where role in ('owner', 'cashier')));

drop trigger if exists log_change on public.guarantors;
create trigger log_change after insert or update or delete on public.guarantors
  for each row execute function public.log_change();

create or replace function emilock_private.create_guarantor(
  p_shop uuid,
  p_name text,
  p_phone text,
  p_relation text,
  p_consent boolean
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  created_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_consent is distinct from true
     or coalesce(length(trim(p_name)), 0) not between 1 and 120
     or coalesce(trim(p_phone), '') !~ '^[0-9]{10}$'
     or coalesce(length(trim(p_relation)), 0) not between 1 and 60
  then raise exception 'Valid name, 10-digit mobile, relation, and consent are required' using errcode = '22023'; end if;

  insert into public.guarantors(shop, name, phone, relation)
  values (p_shop, trim(p_name), trim(p_phone), trim(p_relation))
  returning id into created_id;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'guarantor.created', null, null,
    jsonb_build_object('guarantor', created_id, 'relation', trim(p_relation))
  );
  return created_id;
end $$;

create or replace function public.create_guarantor(
  p_shop uuid,
  p_name text,
  p_phone text,
  p_relation text,
  p_consent boolean
)
returns uuid language sql security invoker set search_path = '' as $$
  select emilock_private.create_guarantor(p_shop, p_name, p_phone, p_relation, p_consent);
$$;

create or replace function emilock_private.link_agreement_guarantor(
  p_shop uuid,
  p_loan uuid,
  p_guarantor uuid
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if not exists (select 1 from public.agreements where shop = p_shop and id = p_loan)
     or not exists (select 1 from public.guarantors where shop = p_shop and id = p_guarantor)
  then raise exception 'Agreement or guarantor unavailable' using errcode = '42501'; end if;

  insert into public.agreement_guarantors(shop, loan, guarantor, linked_by, linked_at)
  values (p_shop, p_loan, p_guarantor, auth.uid(), now())
  on conflict (shop, loan) do update set
    guarantor = excluded.guarantor,
    linked_by = auth.uid(),
    linked_at = now();

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'guarantor.linked', null, null,
    jsonb_build_object('guarantor', p_guarantor)
  );
end $$;

create or replace function public.link_agreement_guarantor(p_shop uuid, p_loan uuid, p_guarantor uuid)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.link_agreement_guarantor(p_shop, p_loan, p_guarantor);
$$;

create or replace function emilock_private.unlink_agreement_guarantor(p_shop uuid, p_loan uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from public.agreement_guarantors where shop = p_shop and loan = p_loan;
  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'guarantor.unlinked', null, null, '{}'::jsonb
  );
end $$;

create or replace function public.unlink_agreement_guarantor(p_shop uuid, p_loan uuid)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.unlink_agreement_guarantor(p_shop, p_loan);
$$;

create or replace function emilock_private.invite_guarantor(p_shop uuid, p_guarantor uuid, p_email text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if coalesce(trim(p_email), '') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Invalid email' using errcode = '22023'; end if;
  if not exists (select 1 from public.guarantors where shop = p_shop and id = p_guarantor) then
    raise exception 'Guarantor unavailable' using errcode = '42501'; end if;
  if exists (select 1 from emilock_private.guarantor_accounts where shop = p_shop and guarantor = p_guarantor) then
    raise exception 'Guarantor portal account already linked' using errcode = '23505'; end if;

  insert into emilock_private.guarantor_access_invites(shop, guarantor, email, expires_at)
  values (p_shop, p_guarantor, lower(trim(p_email)), now() + interval '1 day')
  on conflict (shop, guarantor) do update set email = excluded.email, expires_at = excluded.expires_at;
end $$;

create or replace function public.invite_guarantor(p_shop uuid, p_guarantor uuid, p_email text)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.invite_guarantor(p_shop, p_guarantor, p_email);
$$;

create or replace function emilock_private.claim_guarantor_access()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or exists (select 1 from public.members where actor = auth.uid()) then return; end if;
  with claimed as (
    delete from emilock_private.guarantor_access_invites i using auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and lower(u.email) = i.email and i.expires_at > now()
      and not exists (
        select 1 from emilock_private.guarantor_accounts a
        where a.shop = i.shop and (a.guarantor = i.guarantor or a.account = u.id)
      )
    returning i.shop, i.guarantor
  )
  insert into emilock_private.guarantor_accounts(shop, guarantor, account, linked_by)
  select shop, guarantor, auth.uid(), auth.uid() from claimed;
end $$;

create or replace function public.claim_guarantor_access()
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.claim_guarantor_access();
$$;

create or replace function emilock_private.unlink_guarantor_account(p_shop uuid, p_guarantor uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  delete from emilock_private.guarantor_access_invites where shop = p_shop and guarantor = p_guarantor;
  delete from emilock_private.guarantor_accounts where shop = p_shop and guarantor = p_guarantor;
end $$;

create or replace function public.unlink_guarantor_account(p_shop uuid, p_guarantor uuid)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.unlink_guarantor_account(p_shop, p_guarantor);
$$;

create or replace function emilock_private.guarantor_loans_json(p_shop uuid, p_guarantor uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with today_ist as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'loan', a.id,
    'customer_name', c.name,
    'model', d.model,
    'serial_tail', d.serial_tail,
    'branch', d.branch,
    'total', tot.total,
    'paid', tot.paid,
    'balance', snap.balance,
    'dpd', snap.dpd,
    'on_hold', snap.on_hold,
    'next_due', nxt.due,
    'last_payment_date', lp.day,
    'status', case
      when snap.balance = 0 then 'Completed'
      when snap.dpd > 0 then 'Overdue'
      when nxt.due = (select d from today_ist) then 'Due today'
      else 'On track'
    end
  ) order by snap.dpd desc, nxt.due asc nulls last), '[]')
  from public.agreement_guarantors ag
  join public.agreements a on a.shop = ag.shop and a.id = ag.loan
  join public.customers c on c.shop = a.shop and c.id = a.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  cross join lateral (
    select
      coalesce((select sum(i.amount) from public.installments i where i.shop = a.shop and i.loan = a.id), 0)::bigint as total,
      coalesce((select sum(e.amount) from public.entries e where e.shop = a.shop and e.loan = a.id), 0)::bigint as paid
  ) tot
  left join lateral (
    select min(i.due) as due
    from (
      select i2.due, sum(i2.amount) over (order by i2.seq) as cum_due
      from public.installments i2 where i2.shop = a.shop and i2.loan = a.id
    ) i
    where i.cum_due > tot.paid
  ) nxt on true
  left join lateral (
    select (max(e.posted) at time zone 'Asia/Kolkata')::date as day
    from public.entries e where e.shop = a.shop and e.loan = a.id and e.amount > 0
  ) lp on true
  where ag.shop = p_shop and ag.guarantor = p_guarantor;
$$;

create or replace function emilock_private.guarantor_overview(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id,
      'name', g.name,
      'phone_tail', g.phone_tail,
      'relation', g.relation,
      'consent_at', g.consent_at,
      'account_linked', exists (
        select 1 from emilock_private.guarantor_accounts ga where ga.shop = g.shop and ga.guarantor = g.id
      ),
      'invite_pending', exists (
        select 1 from emilock_private.guarantor_access_invites gi
        where gi.shop = g.shop and gi.guarantor = g.id and gi.expires_at > now()
      ),
      'loans', loans_data.items,
      'linked_count', jsonb_array_length(loans_data.items),
      'overdue_count', coalesce((
        select count(*) from jsonb_array_elements(loans_data.items) el where el->>'status' = 'Overdue'
      ), 0),
      'completed_count', coalesce((
        select count(*) from jsonb_array_elements(loans_data.items) el where el->>'status' = 'Completed'
      ), 0),
      'total_outstanding', coalesce((
        select sum((el->>'balance')::bigint) from jsonb_array_elements(loans_data.items) el
      ), 0)
    ) order by g.name asc)
    from public.guarantors g
    cross join lateral (
      select emilock_private.guarantor_loans_json(g.shop, g.id) as items
    ) loans_data
    where g.shop = p_shop
  ), '[]');
end $$;

create or replace function public.guarantor_overview(p_shop uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.guarantor_overview(p_shop);
$$;

-- Verified read-only Guarantor Dashboard (scoped strictly to the linked guarantor account)
create or replace function emilock_private.guarantor_dashboard()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'shop_name', s.name,
    'guarantor_name', g.name,
    'relation', g.relation,
    'today', (now() at time zone 'Asia/Kolkata')::date,
    'loans', emilock_private.guarantor_loans_json(g.shop, g.id)
  ) order by s.name asc), '[]')
  from emilock_private.guarantor_accounts ga
  join auth.users u on u.id = ga.account and u.email_confirmed_at is not null
  join public.guarantors g on g.shop = ga.shop and g.id = ga.guarantor
  join public.shops s on s.id = ga.shop
  where ga.account = auth.uid();
$$;

create or replace function public.guarantor_dashboard()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.guarantor_dashboard();
$$;

revoke execute on function
  emilock_private.create_guarantor(uuid, text, text, text, boolean),
  public.create_guarantor(uuid, text, text, text, boolean),
  emilock_private.link_agreement_guarantor(uuid, uuid, uuid),
  public.link_agreement_guarantor(uuid, uuid, uuid),
  emilock_private.unlink_agreement_guarantor(uuid, uuid),
  public.unlink_agreement_guarantor(uuid, uuid),
  emilock_private.invite_guarantor(uuid, uuid, text),
  public.invite_guarantor(uuid, uuid, text),
  emilock_private.claim_guarantor_access(),
  public.claim_guarantor_access(),
  emilock_private.unlink_guarantor_account(uuid, uuid),
  public.unlink_guarantor_account(uuid, uuid),
  emilock_private.guarantor_loans_json(uuid, uuid),
  emilock_private.guarantor_overview(uuid),
  public.guarantor_overview(uuid),
  emilock_private.guarantor_dashboard(),
  public.guarantor_dashboard()
  from public, anon, authenticated;

grant execute on function
  emilock_private.create_guarantor(uuid, text, text, text, boolean),
  public.create_guarantor(uuid, text, text, text, boolean),
  emilock_private.link_agreement_guarantor(uuid, uuid, uuid),
  public.link_agreement_guarantor(uuid, uuid, uuid),
  emilock_private.unlink_agreement_guarantor(uuid, uuid),
  public.unlink_agreement_guarantor(uuid, uuid),
  emilock_private.invite_guarantor(uuid, uuid, text),
  public.invite_guarantor(uuid, uuid, text),
  emilock_private.claim_guarantor_access(),
  public.claim_guarantor_access(),
  emilock_private.unlink_guarantor_account(uuid, uuid),
  public.unlink_guarantor_account(uuid, uuid),
  emilock_private.guarantor_overview(uuid),
  public.guarantor_overview(uuid),
  emilock_private.guarantor_dashboard(),
  public.guarantor_dashboard()
  to authenticated;
