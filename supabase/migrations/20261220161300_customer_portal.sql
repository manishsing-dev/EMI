create table emilock_private.customer_accounts (
 shop uuid not null,
 customer uuid not null,
 account uuid not null references auth.users(id) on delete cascade,
 linked_by uuid not null,
 linked_at timestamptz not null default now(),
 primary key(shop,customer),
 unique(shop,account),
 foreign key(shop,customer) references public.customers(shop,id)
);
alter table emilock_private.customer_accounts enable row level security;
revoke all on emilock_private.customer_accounts from public,anon,authenticated;

create function emilock_private.link_customer(p_shop uuid,p_customer uuid,p_email text,p_account uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
   select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if not exists(select 1 from auth.users where id=p_account and email_confirmed_at is not null
   and lower(email)=lower(trim(p_email))) then
   raise exception 'Verified account does not match' using errcode='22023';
 end if;
 insert into emilock_private.customer_accounts(shop,customer,account,linked_by)
 values(p_shop,p_customer,p_account,auth.uid());
end $$;

create function emilock_private.customer_statement() returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object(
   'id',a.id,'customer',c.name,'shop',s.name,'device',d.model,'price',a.price,'deposit',a.deposit,
   'as_of',(now() at time zone 'Asia/Kolkata')::date,
   'schedule',coalesce((select jsonb_agg(jsonb_build_object('day',i.due,'amount',i.amount) order by i.seq)
      from public.installments i where i.shop=a.shop and i.loan=a.id),'[]'),
   'entries',coalesce((select jsonb_agg(jsonb_build_object('reference',e.ref,'amount',e.amount,
      'day',(e.posted at time zone 'Asia/Kolkata')::date) order by e.posted desc)
      from public.entries e where e.shop=a.shop and e.loan=a.id),'[]'),
   'on_hold',exists(select 1 from public.cases x where x.shop=a.shop and x.loan=a.id and x.resolution is null)
 ) order by a.accepted_at desc),'[]')
 from emilock_private.customer_accounts ca
 join auth.users u on u.id=ca.account and u.email_confirmed_at is not null
 join public.customers c on c.shop=ca.shop and c.id=ca.customer
 join public.shops s on s.id=ca.shop
 join public.agreements a on a.shop=ca.shop and a.customer=ca.customer
 join public.devices d on d.shop=a.shop and d.id=a.device
 where ca.account=auth.uid()
$$;

create function public.link_customer(p_shop uuid,p_customer uuid,p_email text,p_account uuid)
returns void language sql security invoker set search_path='' as $$
 select emilock_private.link_customer(p_shop,p_customer,p_email,p_account)
$$;
create function public.customer_statement() returns jsonb
language sql stable security invoker set search_path='' as $$
 select emilock_private.customer_statement()
$$;
create function emilock_private.unlink_customer(p_shop uuid,p_customer uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
   select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 delete from emilock_private.customer_accounts where shop=p_shop and customer=p_customer;
end $$;
create function public.unlink_customer(p_shop uuid,p_customer uuid)
returns void language sql security invoker set search_path='' as $$
 select emilock_private.unlink_customer(p_shop,p_customer)
$$;
revoke execute on function public.unlink_customer(uuid,uuid),
 emilock_private.unlink_customer(uuid,uuid) from public,anon;
grant execute on function public.unlink_customer(uuid,uuid),
 emilock_private.unlink_customer(uuid,uuid) to authenticated;
revoke execute on function public.link_customer(uuid,uuid,text,uuid), public.customer_statement(),
 emilock_private.link_customer(uuid,uuid,text,uuid), emilock_private.customer_statement() from public,anon;
grant execute on function public.link_customer(uuid,uuid,text,uuid), public.customer_statement(),
 emilock_private.link_customer(uuid,uuid,text,uuid), emilock_private.customer_statement() to authenticated;
