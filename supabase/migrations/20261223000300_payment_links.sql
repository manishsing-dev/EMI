-- Test merchant only. One provider payment, one ledger posting, one immutable receipt.
alter table public.entries drop constraint entries_payment_mode_check;
alter table public.entries add constraint entries_payment_mode_check check(payment_mode in ('cash','upi','bank_transfer','razorpay'));
create table emilock_private.payment_links(
 id uuid primary key,
 shop uuid not null,loan uuid not null,amount bigint not null check(amount>0),
 foreign key(shop,loan) references public.agreements(shop,id),
 opened timestamptz not null default now(),creator uuid not null,
 provider_id text unique, short_url text,
 status text not null default 'creating' check(status in ('creating','issued','paid','review','expired','cancelled','failed')),
 payment_id text unique, event_id text unique, entry_id uuid unique references public.entries,
 received_at timestamptz, reason text
);
create index payment_link_shop on emilock_private.payment_links(shop,opened desc);
create unique index one_open_link on emilock_private.payment_links(shop,loan) where status in ('creating','issued','review');
revoke all on emilock_private.payment_links from public,anon,authenticated;
create trigger link_change after insert or update on emilock_private.payment_links
for each row execute function emilock_private.signal_workspace('portfolio');

create function public.payment_link_console(p_shop uuid,p_loan uuid default null,p_amount bigint default null,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l emilock_private.payment_links; snap record;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(select 1 from public.members
   where shop=p_shop and actor=auth.uid() and role='owner') then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_id is null then
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.opened desc),'[]') from (
   select id,loan,amount,opened,status,provider_id,short_url,payment_id,entry_id,reason,received_at
   from emilock_private.payment_links where shop=p_shop order by opened desc limit 100
  ) x);
 end if;
 perform 1 from public.agreements where id=p_loan and shop=p_shop and voided_at is null for update;
 if not found then raise exception 'Agreement unavailable' using errcode='42501'; end if;
 select * into l from emilock_private.payment_links where id=p_id;
 if found then
   if (l.shop,l.loan,l.amount) is distinct from (p_shop,p_loan,p_amount) then raise exception 'Reference conflict'; end if;
   return jsonb_build_object('id',l.id,'status',l.status,'short_url',l.short_url,'fresh',false);
 end if;
 select * into snap from emilock_private.loan_compliance_snapshot(p_shop,p_loan);
 if snap.on_hold or p_amount is null or p_amount<=0 or p_amount>snap.balance then raise exception 'Check the balance and dispute status' using errcode='22023'; end if;
 insert into emilock_private.payment_links(id,shop,loan,amount,creator) values(p_id,p_shop,p_loan,p_amount,auth.uid());
 perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner','payment_link.requested',null,null,jsonb_build_object('reference',p_id,'amount',p_amount));
 return jsonb_build_object('id',p_id,'amount',p_amount,'fresh',true);
end $$;
revoke execute on function public.payment_link_console from public,anon;
grant execute on function public.payment_link_console to authenticated;

create function public.attach_payment_link(p_shop uuid,p_id uuid,p_provider text,p_url text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if p_provider is null and p_url is null then
  update emilock_private.payment_links set status='failed',reason='Order rejected'
   where id=p_id and shop=p_shop and status='creating';
 elsif p_provider ~ '^plink_[A-Za-z0-9]+$' and p_url ~ '^https://(rzp[.]io|rzp[.]to|razorpay[.]com)/' then
  update emilock_private.payment_links set status='issued',provider_id=p_provider,short_url=p_url
   where id=p_id and shop=p_shop and status='creating';
 else raise exception 'Invalid payment link'; end if;
 if not found then raise exception 'Order not awaiting link'; end if;
end $$;

-- Gateway inserts are accepted only during a service-only settlement of this exact link.
create or replace function public.check_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare balance bigint; original bigint;
begin
 if new.payment_mode='razorpay' and new.undo is null then
   if new.actor is not null or not exists(select 1 from emilock_private.payment_links l
     where l.shop=new.shop and l.loan=new.loan and l.amount=new.amount and l.status='issued'
     and l.payment_id is not null and l.entry_id is null and new.ref='RZP-'||upper(l.id::text))
   then raise exception 'Unverified gateway posting' using errcode='42501'; end if;
 elsif (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
  select 1 from public.members where actor=auth.uid() and shop=new.shop and
  (role='owner' or (role='cashier' and new.undo is null))
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 new.ref:=upper(trim(new.ref));
 perform 1 from public.agreements where shop=new.shop and id=new.loan and voided_at is null for update;
 if not found then raise exception 'Unavailable'; end if;
 select sum(amount) into balance from public.installments where loan=new.loan;
 select balance-coalesce(sum(amount),0) into balance from public.entries where loan=new.loan;
 if new.undo is null then
  if new.amount<=0 or new.amount>balance then raise exception 'Invalid payment'; end if;
 else
  select amount,payment_mode into original,new.payment_mode from public.entries where id=new.undo and loan=new.loan and undo is null;
  if original is null or new.amount<>-original or coalesce(trim(new.reason),'')='' then raise exception 'Invalid reversal'; end if;
 end if;
 return new;
end $$;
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
  perform 1 from public.agreements where shop = p_shop and id = p_loan and voided_at is null for update;
  if not found then raise exception 'Unavailable' using errcode = '42501'; end if;
  select * into existing from public.entries where shop = p_shop and ref = reference;
  if found then
    if existing.loan = p_loan and existing.amount = p_amount and existing.undo is null and existing.payment_mode=p_mode then
      return existing.id;
    end if;
    raise exception 'Payment reference already used' using errcode = '23505';
  end if;
  insert into public.entries(shop, loan, amount, ref, payment_mode)
  values (p_shop, p_loan, p_amount, reference, p_mode) returning id into posted_id;
  return posted_id;
end $$;


create or replace function emilock_private.post_cash(p_shop uuid,p_loan uuid,p_amount bigint,p_ref text)
returns uuid language sql security definer set search_path='' as $$
 select emilock_private.post_payment(p_shop,p_loan,p_amount,p_ref,'cash')
$$;

create function public.reconcile_payment_link(p_shop uuid,p_id uuid,p_provider text,p_event text,p_state text,p_amount bigint,p_payment text)
returns text language plpgsql security definer set search_path='' as $$
declare l emilock_private.payment_links; snap record; posted uuid;
begin
 if nullif(trim(p_event),'') is null or length(p_event)>200 or coalesce(p_state,'') not in ('paid','expired','cancelled') then raise exception 'Invalid event'; end if;
 select * into l from emilock_private.payment_links where shop=p_shop and id=p_id and provider_id=p_provider for update;
 if not found then raise exception 'Unknown payment link'; end if;
 if l.amount is distinct from p_amount then raise exception 'Amount mismatch'; end if;
 if l.status in ('paid','review') then
   if p_state='paid' and l.payment_id is distinct from p_payment then raise exception 'Conflicting payment'; end if;
   return l.status;
 end if;
 if p_state<>'paid' then
   update emilock_private.payment_links set status=p_state,event_id=p_event where id=p_id and status='issued';
   return p_state;
 end if;
 if coalesce(p_payment,'') !~ '^pay_[a-zA-Z0-9]+$' then raise exception 'Invalid payment id'; end if;
 perform 1 from public.agreements where shop=p_shop and id=l.loan for update;
 select * into snap from emilock_private.loan_compliance_snapshot(p_shop,l.loan);
 update emilock_private.payment_links set payment_id=p_payment,event_id=p_event,received_at=now() where id=p_id;
 if l.status<>'issued' or snap.on_hold or snap.balance<l.amount or exists(select 1 from public.agreements where id=l.loan and voided_at is not null) then
  update emilock_private.payment_links set status='review',reason='Review settlement, balance or dispute before allocating' where id=p_id;
  return 'review';
 end if;
 insert into public.entries(shop,loan,ref,actor,amount,payment_mode)
   values(p_shop,l.loan,'RZP-'||upper(l.id::text),null,l.amount,'razorpay') returning id into posted;
 update emilock_private.payment_links set status='paid',entry_id=posted where id=p_id;
 return 'paid';
end $$;
revoke execute on function public.attach_payment_link,public.reconcile_payment_link from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.attach_payment_link,public.reconcile_payment_link to service_role;
 end if;
end $$;
