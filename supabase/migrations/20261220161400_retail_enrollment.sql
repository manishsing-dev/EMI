create table emilock_private.device_enrollments (
 id uuid primary key,
 shop uuid not null,
 customer uuid not null,
 device uuid not null unique,
 actor uuid not null,
 consented_at timestamptz not null default now(),
 consent_text text not null,
 metadata jsonb not null,
 foreign key(shop,customer) references public.customers(shop,id),
 foreign key(shop,device) references public.devices(shop,id)
);
create table emilock_private.customer_access_invites (
 shop uuid not null,
 customer uuid not null,
 email text not null,
 expires_at timestamptz not null default now()+interval '1 day',
 primary key(shop,customer),
 unique(shop,email),
 foreign key(shop,customer) references public.customers(shop,id)
);
alter table emilock_private.device_enrollments enable row level security;
alter table emilock_private.customer_access_invites enable row level security;
revoke all on emilock_private.device_enrollments,emilock_private.customer_access_invites from public,anon,authenticated;

create function emilock_private.enroll_device(p_shop uuid,p_branch text,p_request uuid,p_name text,
 p_phone text,p_serial text,p_model text,p_metadata jsonb,p_consent boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare registration emilock_private.device_enrollments%rowtype; customer_id uuid; device_id uuid; existing_name text;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
  select 1 from public.members m join public.shops s on s.id=m.shop
  where m.shop=p_shop and m.actor=auth.uid() and m.role='owner' and p_branch=any(s.branches)
 ) then raise exception 'Shop or branch unavailable' using errcode='42501'; end if;
 if p_request is null or p_consent is distinct from true or
    coalesce(length(trim(p_name)),0) not between 1 and 120 or
    coalesce(p_phone,'') !~ '^[0-9]{10}$' or
    coalesce(upper(trim(p_serial)),'') !~ '^[A-Z0-9-]{5,50}$' or
    coalesce(length(trim(p_model)),0) not between 1 and 120 or
    jsonb_typeof(p_metadata) is distinct from 'object' or length(p_metadata::text)>3000
 then raise exception 'Invalid registration details' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 select * into registration from emilock_private.device_enrollments where id=p_request;
 if found then
  if registration.shop<>p_shop or registration.actor<>auth.uid() then
   raise exception 'Registration unavailable' using errcode='42501';
  end if;
  return jsonb_build_object('reference',registration.id,'customer',registration.customer,'device',registration.device);
 end if;
 insert into public.customers(shop,name,phone) values(p_shop,trim(p_name),p_phone)
 on conflict(shop,phone) do nothing returning id into customer_id;
 if customer_id is null then
  select id,name into customer_id,existing_name from public.customers where shop=p_shop and phone=p_phone;
  if lower(existing_name) is distinct from lower(trim(p_name)) then
   raise exception 'Phone already belongs to a different customer' using errcode='23505';
  end if;
 end if;
 insert into public.devices(shop,branch,serial,model)
 values(p_shop,p_branch,upper(trim(p_serial)),trim(p_model)) returning id into device_id;
 insert into emilock_private.device_enrollments(id,shop,customer,device,actor,consent_text,metadata)
 values(p_request,p_shop,customer_id,device_id,auth.uid(),
 'ENROLL-v1: Customer agrees that the shop may store contact and device details to prepare and service the EMI agreement.',p_metadata);
 return jsonb_build_object('reference',p_request,'customer',customer_id,'device',device_id);
end $$;
create function public.enroll_device(p_shop uuid,p_branch text,p_request uuid,p_name text,
 p_phone text,p_serial text,p_model text,p_metadata jsonb,p_consent boolean)
returns jsonb language sql security invoker set search_path='' as $$
 select emilock_private.enroll_device(p_shop,p_branch,p_request,p_name,p_phone,p_serial,p_model,p_metadata,p_consent)
$$;

create function emilock_private.invite_customer(p_shop uuid,p_customer uuid,p_email text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
  select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if coalesce(trim(p_email),'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
  raise exception 'Invalid email' using errcode='22023'; end if;
 if exists(select 1 from emilock_private.customer_accounts where shop=p_shop and customer=p_customer) then
  raise exception 'Customer already linked' using errcode='23505'; end if;
 insert into emilock_private.customer_access_invites(shop,customer,email)
 values(p_shop,p_customer,lower(trim(p_email)))
 on conflict(shop,customer) do update set email=excluded.email,expires_at=excluded.expires_at;
end $$;
create function public.invite_customer(p_shop uuid,p_customer uuid,p_email text)
returns void language sql security invoker set search_path='' as $$
 select emilock_private.invite_customer(p_shop,p_customer,p_email)
$$;
create function emilock_private.claim_customer_access()
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or exists(select 1 from public.members where actor=auth.uid()) then return; end if;
 with claimed as (
  delete from emilock_private.customer_access_invites i using auth.users u
  where u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=i.email and i.expires_at>now()
  and not exists(select 1 from emilock_private.customer_accounts a where a.shop=i.shop and (a.customer=i.customer or a.account=u.id))
  returning i.shop,i.customer
 )
 insert into emilock_private.customer_accounts(shop,customer,account,linked_by)
 select shop,customer,auth.uid(),auth.uid() from claimed;
end $$;
create function public.claim_customer_access() returns void
language sql security invoker set search_path='' as $$ select emilock_private.claim_customer_access() $$;

create or replace function emilock_private.unlink_customer(p_shop uuid,p_customer uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
   select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 delete from emilock_private.customer_access_invites where shop=p_shop and customer=p_customer;
 delete from emilock_private.customer_accounts where shop=p_shop and customer=p_customer;
end $$;

revoke execute on function public.enroll_device(uuid,text,uuid,text,text,text,text,jsonb,boolean),
 emilock_private.enroll_device(uuid,text,uuid,text,text,text,text,jsonb,boolean),
 public.invite_customer(uuid,uuid,text),emilock_private.invite_customer(uuid,uuid,text),
 public.claim_customer_access(),emilock_private.claim_customer_access() from public,anon;
grant execute on function public.enroll_device(uuid,text,uuid,text,text,text,text,jsonb,boolean),
 emilock_private.enroll_device(uuid,text,uuid,text,text,text,text,jsonb,boolean),
 public.invite_customer(uuid,uuid,text),emilock_private.invite_customer(uuid,uuid,text),
 public.claim_customer_access(),emilock_private.claim_customer_access() to authenticated;
