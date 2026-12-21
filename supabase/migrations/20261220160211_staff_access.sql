-- Supabase only. Local fixtures live in admin-web/demo.ts.
alter table public.shops add column branches text[] not null default array['Main']
 check(cardinality(branches) between 1 and 100 and array_position(branches,null) is null);
update public.shops s set branches=(select array_agg(distinct d.branch) from public.devices d where d.shop=s.id)
 where exists(select 1 from public.devices d where d.shop=s.id);
create policy configured_branch on public.devices as restrictive for insert to authenticated
 with check(exists(select 1 from public.shops s where s.id=shop and branch=any(s.branches)));
alter table public.members alter column role set not null;
alter table public.members add foreign key (actor) references auth.users(id) on delete cascade;
create index members_by_actor on public.members(actor,shop);
create index agreements_by_shop on public.agreements(shop,accepted_at);
create index entries_by_loan on public.entries(loan,posted);
create index cases_by_shop on public.cases(shop,opened);

-- All tenant policies depend on membership. Fail closed for password-only sessions.
alter policy self on public.members using (
 actor=(select auth.uid()) and (select auth.jwt()->>'aal')='aal2'
);
alter policy resolve on public.cases with check (
 resolution is not null and shop in(select shop from public.members where role='owner')
);
alter table public.customers add column phone_tail text generated always as (right(phone,4)) stored;
alter table public.devices add column serial_tail text generated always as (right(serial,4)) stored;
alter table public.devices add column sold boolean not null default false;
update public.devices d set sold=true where exists(select 1 from public.agreements a where a.device=d.id);
alter table public.devices add check(length(trim(branch)) between 1 and 80 and length(model)<=120 and length(serial)<=100);
alter table public.customers add check(length(name)<=120);
alter table public.entries add check(length(ref)<=100 and length(reason)<=1000);
alter table public.cases add check(length(reason)<=2000 and length(resolution)<=2000);
alter table public.agreements add check(length(signer)<=120);
revoke select on public.customers,public.devices from authenticated;
grant select(shop,id,name,phone_tail,consent_at) on public.customers to authenticated;
grant select(shop,id,model,serial_tail,branch,sold) on public.devices to authenticated;

create or replace function public.activate() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.customers where shop=new.shop and id=new.customer and name=new.signer)
 or new.first_due < (now() at time zone 'Asia/Kolkata')::date then raise exception 'Invalid agreement'; end if;
 update public.devices set sold=true where shop=new.shop and id=new.device and not sold;
 if not found then raise exception 'Unavailable'; end if;
 insert into public.installments select new.shop,new.id,s.* from public.schedule(new.price,new.deposit,new.fee,new.bps,new.months,new.method,new.first_due) s;
 return new;
end $$;

-- BEFORE triggers run before INSERT policy checks. Check scope before taking a loan lock.
create or replace function public.check_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare balance bigint; original bigint;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
  select 1 from public.members where actor=auth.uid() and shop=new.shop and
  (role='owner' or (role='cashier' and new.undo is null))
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 new.ref:=upper(trim(new.ref));
 perform 1 from public.agreements where shop=new.shop and id=new.loan for update;
 if not found then raise exception 'Unavailable'; end if;
 select sum(amount) into balance from public.installments where loan=new.loan;
 select balance-coalesce(sum(amount),0) into balance from public.entries where loan=new.loan;
 if new.undo is null then
  if new.amount<=0 or new.amount>balance then raise exception 'Invalid payment'; end if;
 else
  select amount into original from public.entries where id=new.undo and loan=new.loan and undo is null;
  if original is null or new.amount<>-original or coalesce(trim(new.reason),'')='' then raise exception 'Invalid reversal'; end if;
 end if;
 return new;
end $$;
alter function public.schedule(bigint,bigint,bigint,int,int,text,date) set search_path='';
revoke execute on function public.activate(), public.check_entry(),public.schedule(bigint,bigint,bigint,int,int,text,date) from public,anon,authenticated;
grant execute on function public.schedule(bigint,bigint,bigint,int,int,text,date) to authenticated;

create table public.audit_events(
 id uuid primary key default gen_random_uuid(), shop uuid not null references public.shops,
 actor uuid, entity uuid not null, action text not null, recorded_at timestamptz not null default now()
);
alter table public.audit_events enable row level security;
revoke all on public.audit_events from public,anon,authenticated;
grant select on public.audit_events to authenticated;
create policy owner_read on public.audit_events for select to authenticated using(shop in(select shop from public.members where role='owner'));
create index audit_by_shop on public.audit_events(shop,recorded_at);
create function public.log_change() returns trigger language plpgsql security definer set search_path='' as $$
declare row_data jsonb:=case when tg_op='DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
 insert into public.audit_events(shop,actor,entity,action) values(
 (row_data->>'shop')::uuid,auth.uid(),coalesce(row_data->>'id',row_data->>'actor')::uuid,
 tg_table_name||'.'||lower(tg_op));
 return null;
end $$;
revoke execute on function public.log_change() from public,anon,authenticated;
do $$
declare t text;
begin
 foreach t in array array['members','customers','devices','agreements','entries','cases'] loop
 execute format('create trigger log_change after insert or update or delete on public.%I for each row execute function public.log_change()',t);
 end loop;
end $$;

-- Single consistent read. Refuse oversized workspaces instead of silently reporting partial balances.
create function public.retail_snapshot(p_shop uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare access_role text;
begin
 select role into access_role from public.members where shop=p_shop and actor=auth.uid();
 if access_role is null then raise exception 'Forbidden' using errcode='42501'; end if;
 if (select count(*) from public.installments where shop=p_shop)>20000
 or (select count(*) from public.entries where shop=p_shop)>10000
 or (select count(*) from public.customers where shop=p_shop)>3000
 or (select count(*) from public.devices where shop=p_shop)>3000
 or (select count(*) from public.cases where shop=p_shop)>2000 then
 raise exception 'Workspace capacity exceeded' using errcode='54000'; end if;
 return jsonb_build_object(
 'today',(now() at time zone 'Asia/Kolkata')::date,'role',access_role,
 'customers',coalesce((select jsonb_agg(x) from (select id,name,phone_tail as phone,consent_at from public.customers where shop=p_shop order by consent_at desc,name)x),'[]'),
 'devices',coalesce((select jsonb_agg(x) from (select id,model,serial_tail as serial,branch,sold from public.devices where shop=p_shop order by model)x),'[]'),
 'loans',coalesce((select jsonb_agg(x) from (select a.*,a.first_due as start,c.name,c.phone_tail as phone,d.branch,d.model,d.serial_tail as serial from public.agreements a join public.customers c on a.customer=c.id join public.devices d on a.device=d.id where a.shop=p_shop order by a.accepted_at desc)x),'[]'),
 'plan',coalesce((select jsonb_agg(x) from (select loan,seq,due as day,amount from public.installments where shop=p_shop order by seq)x),'[]'),
 'payments',coalesce((select jsonb_agg(x) from (select e.*,(e.posted at time zone 'Asia/Kolkata')::date as day from public.entries e where shop=p_shop order by posted desc)x),'[]'),
 'cases',coalesce((select jsonb_agg(x) from (select * from public.cases where shop=p_shop order by opened desc)x),'[]')
 );
end $$;
revoke execute on function public.retail_snapshot(uuid) from public,anon;
grant execute on function public.retail_snapshot(uuid) to authenticated;
