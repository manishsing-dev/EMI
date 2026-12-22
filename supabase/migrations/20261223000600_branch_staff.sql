-- Scoped staff do not receive a shop-wide membership. Existing shop RPCs and
-- raw tables therefore remain inaccessible to a branch-only identity.
create table emilock_private.branch_staff(
 shop uuid references public.shops,actor uuid references auth.users on delete cascade,
 branch text not null,job text not null,permissions text[] not null,suspended boolean not null default false,
 primary key(shop,actor)
);
revoke all on emilock_private.branch_staff from public,anon,authenticated;
create index scoped_actor on emilock_private.branch_staff(actor,shop);
create index scoped_inventory on public.devices(shop,branch,id);

create function emilock_private.branch_permissions(job text) returns text[]
language sql immutable set search_path='' as $$
 select case job
 when 'administrator' then array['inventory','register','agreements','collect','export','disputes']
 when 'branch_manager' then array['inventory','register','agreements','collect','export','disputes']
 when 'salesperson' then array['inventory','register']
 when 'collection_agent' then array['agreements','collect']
 when 'accountant' then array['agreements','export']
 when 'compliance_reviewer' then array['agreements','disputes']
 when 'auditor' then array['inventory','agreements','disputes','export']
 end
$$;

create function emilock_private.guard_staff_scope() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtext(new.shop::text),hashtext(new.actor::text));
 if tg_table_name='members' then
   if exists(select 1 from emilock_private.branch_staff where shop=new.shop and actor=new.actor)
    then raise exception 'Remove the branch assignment before granting shop access'; end if;
 elsif exists(select 1 from public.members where shop=new.shop and actor=new.actor)
    then raise exception 'Remove shop-wide access before assigning a branch';
 end if;
 return new;
end $$;
create trigger guard_member_scope before insert or update on public.members for each row execute function emilock_private.guard_staff_scope();
create trigger guard_branch_scope before insert or update on emilock_private.branch_staff for each row execute function emilock_private.guard_staff_scope();

create function public.branch_admin(p_shop uuid,p_action text default 'list',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare target uuid:=(p_data->>'actor')::uuid; job_name text:=p_data->>'job'; location_name text:=p_data->>'branch';
 allowed text[]; chosen text[]; note text:=trim(coalesce(p_data->>'reason',''));
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(select 1 from public.members where actor=auth.uid() and shop=p_shop and role='owner')
 then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action<>'list' then
  if target is null or target=auth.uid() or length(note) not between 5 and 500 then raise exception 'Verify staff account and reason'; end if;
  if p_action='assign' then
   allowed:=emilock_private.branch_permissions(job_name);
   chosen:=array(select distinct jsonb_array_elements_text(p_data->'permissions'));
   if allowed is null or not (chosen <@ allowed) or not (chosen && array['inventory','agreements'])
      or ('collect'=any(chosen) and not 'agreements'=any(chosen))
      or ('register'=any(chosen) and not 'inventory'=any(chosen))
      or ('disputes'=any(chosen) and not 'agreements'=any(chosen))
      or not exists(select 1 from public.shops where id=p_shop and location_name=any(branches))
      or not exists(select 1 from auth.users where id=target and email_confirmed_at is not null)
   then raise exception 'Invalid scope, permissions or unverified staff account' using errcode='22023'; end if;
   insert into emilock_private.branch_staff(shop,actor,branch,job,permissions)
     values(p_shop,target,location_name,job_name,chosen)
     on conflict(shop,actor) do update set branch=excluded.branch,job=excluded.job,permissions=excluded.permissions;
  elsif p_action in ('suspend','resume') then
   update emilock_private.branch_staff set suspended=p_action='suspend' where shop=p_shop and actor=target;
   if not found then raise exception 'Unknown branch staff'; end if;
  elsif p_action='remove' then
   delete from emilock_private.branch_staff where shop=p_shop and actor=target;
   if not found then raise exception 'Unknown branch staff'; end if;
  else raise exception 'Unknown action'; end if;
  insert into public.access_signals(actor,shop) values(target,p_shop) on conflict(actor,shop) do update set revision=excluded.revision;
  insert into public.workspace_signals(shop,topic) values(p_shop,'staff') on conflict(shop,topic) do update set revision=excluded.revision;
  perform emilock_private.write_compliance_audit(p_shop,null,'owner','branch.'||p_action,null,null,p_data);
 end if;
 return jsonb_build_object('roles',(select jsonb_object_agg(role_name,emilock_private.branch_permissions(role_name))
   from unnest(array['administrator','branch_manager','salesperson','collection_agent','accountant','compliance_reviewer','auditor']) role_name),
  'people',coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('email',u.email) order by b.branch,u.email)
  from emilock_private.branch_staff b join auth.users u on u.id=b.actor where b.shop=p_shop),'[]'));
end $$;

create function public.my_branches() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('shop',b.shop,'name',s.name,'branch',b.branch,'job',b.job)),'[]')
 from emilock_private.branch_staff b join public.shops s on s.id=b.shop and b.branch=any(s.branches)
 where b.actor=auth.uid() and not b.suspended and (auth.jwt()->>'aal')='aal2'
$$;

create function public.branch_workspace(p_shop uuid,p_action text default 'read',p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare b emilock_private.branch_staff; target uuid; v_ref text; posted uuid; amount_in bigint; page_no integer:=coalesce((p_data->>'page')::int,0);
begin
 select * into b from emilock_private.branch_staff where shop=p_shop and actor=auth.uid() and not suspended for share;
 if not found or (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(select 1 from public.shops where id=p_shop and b.branch=any(branches))
 then raise exception 'Forbidden' using errcode='42501'; end if;
 if page_no not between 0 and 10000 then raise exception 'Invalid page'; end if;
 if p_action='register' and 'register'=any(b.permissions) then
   insert into public.devices(shop,branch,serial,model) values(p_shop,b.branch,upper(trim(p_data->>'serial')),trim(p_data->>'model')) returning id into target;
 elsif p_action='collect' and 'collect'=any(b.permissions) then
   target:=(p_data->>'loan')::uuid; amount_in:=(p_data->>'amount')::bigint; v_ref:=upper(trim(p_data->>'ref'));
   perform 1 from public.agreements a join public.devices d on d.shop=a.shop and d.id=a.device
    where a.shop=p_shop and a.id=target and d.branch=b.branch and a.voided_at is null and a.return_closed_at is null for update of a,d;
   if not found then raise exception 'Forbidden' using errcode='42501'; end if;
   select id into posted from public.entries where shop=p_shop and loan=target and actor=auth.uid() and amount=amount_in and payment_mode='cash' and ref=v_ref;
   if not found then
     insert into public.entries(shop,loan,amount,ref) values(p_shop,target,amount_in,v_ref) returning id into posted;
   end if;
 elsif p_action is distinct from 'read' then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action<>'read' then
   perform emilock_private.write_compliance_audit(p_shop,case when posted is not null then target end,'staff','branch.'||p_action,null,null,
    jsonb_build_object('branch',b.branch,'target',target,'entry',posted));
 end if;
 return jsonb_build_object('branch',b.branch,'job',b.job,'permissions',b.permissions,'receipt',posted,
 'inventory',case when 'inventory'=any(b.permissions) then coalesce((select jsonb_agg(to_jsonb(x)) from (
   select id,model,serial_tail,sold from public.devices where shop=p_shop and branch=b.branch and archived_at is null
    order by model,id limit 51 offset page_no*50) x),'[]') end,
 'agreements',case when 'agreements'=any(b.permissions) then coalesce((select jsonb_agg(to_jsonb(x)) from (
   select a.id,c.name,d.model,snap.balance,snap.dpd,snap.on_hold,
     case when 'disputes'=any(b.permissions) then (select count(*) from public.cases where loan=a.id and resolution is null) end as disputes
   from public.agreements a join public.devices d on d.shop=a.shop and d.id=a.device
   join public.customers c on c.shop=a.shop and c.id=a.customer
   cross join lateral emilock_private.loan_compliance_snapshot(p_shop,a.id) snap
   where a.shop=p_shop and d.branch=b.branch and a.voided_at is null and a.return_closed_at is null
   order by a.accepted_at desc,a.id limit 51 offset page_no*50) x),'[]') end);
end $$;

revoke execute on function public.branch_admin,public.my_branches,public.branch_workspace from public,anon;
grant execute on function public.branch_admin,public.my_branches,public.branch_workspace to authenticated;

create or replace function public.check_entry() returns trigger language plpgsql security definer set search_path='' as $$
declare balance bigint; original bigint;
begin
 if new.payment_mode='razorpay' and new.undo is null then
   if new.actor is not null or not exists(select 1 from emilock_private.payment_links l
     where l.shop=new.shop and l.loan=new.loan and l.amount=new.amount and l.status='issued'
     and l.payment_id is not null and l.entry_id is null and new.ref='RZP-'||upper(l.id::text))
   then raise exception 'Unverified gateway posting' using errcode='42501'; end if;
 elsif new.undo is null and new.payment_mode='cash' and (auth.jwt()->>'aal')='aal2'
    and exists(select 1 from emilock_private.branch_staff b join public.agreements a on a.shop=b.shop
      join public.devices d on d.shop=b.shop and d.id=a.device and d.branch=b.branch
      where b.shop=new.shop and a.id=new.loan and b.actor=auth.uid() and not b.suspended and 'collect'=any(b.permissions)) then
   null;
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
