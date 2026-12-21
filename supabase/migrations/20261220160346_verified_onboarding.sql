create schema emilock_private;
revoke all on schema emilock_private from public, anon, authenticated;
grant usage on schema emilock_private to authenticated;
alter function public.staff_list(uuid) set schema emilock_private;
alter function public.set_staff(uuid,uuid,text) set schema emilock_private;
create function public.staff_list(p_shop uuid) returns table(account uuid,staff_role text,email text)
language sql stable security invoker set search_path='' as $$
 select * from emilock_private.staff_list(p_shop)
$$;
create function public.set_staff(p_shop uuid,p_account uuid,p_role text)
returns void language sql security invoker set search_path='' as $$
 select emilock_private.set_staff(p_shop,p_account,p_role)
$$;

create table emilock_private.pending_owners(
 shop uuid primary key references public.shops(id),
 email text unique not null check(email=lower(trim(email))),
 valid_until timestamptz not null default now()+interval '7 days'
);
alter table emilock_private.pending_owners enable row level security;
revoke all on emilock_private.pending_owners from public,anon,authenticated;

-- Consume an operator-issued invitation only after verified email and MFA.
create function emilock_private.claim_owner() returns boolean
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or auth.uid() is null
 then raise exception 'Forbidden' using errcode='42501'; end if;
 delete from emilock_private.pending_owners p using auth.users u
 where u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=p.email
 and p.valid_until>now() and not exists(select 1 from public.members m where m.shop=p.shop and m.role='owner')
 returning p.shop into target;
 if not found then return false; end if;
 insert into public.members(shop,actor,role) values(target,auth.uid(),'owner');
 return true;
end $$;
create function public.claim_owner() returns boolean language sql security invoker set search_path='' as $$
 select emilock_private.claim_owner()
$$;
revoke execute on function public.staff_list(uuid),public.set_staff(uuid,uuid,text),public.claim_owner(),emilock_private.claim_owner() from public,anon;
grant execute on function public.staff_list(uuid),public.set_staff(uuid,uuid,text),public.claim_owner(),emilock_private.claim_owner() to authenticated;

create index agreements_customer on public.agreements(shop,customer);
create index agreements_device on public.agreements(shop,device);
create index cases_loan on public.cases(shop,loan);
create index entries_loan on public.entries(shop,loan);
create index installments_loan on public.installments(shop,loan);

alter policy self on public.members using(actor=(select auth.uid()) and (select auth.jwt())->>'aal'='aal2');
drop policy stock on public.devices;
alter policy own on public.devices with check(shop in (select shop from public.members where role in ('owner','clerk')));
drop policy collect on public.entries;
alter policy own on public.entries with check(shop in (select shop from public.members where role='owner') or
 (undo is null and shop in (select shop from public.members where role='cashier')));
