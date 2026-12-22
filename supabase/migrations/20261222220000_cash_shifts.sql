-- An operator has at most one open till per shop. The till branch is where
-- cash changes hands, which can differ from the device's inventory branch.
create table emilock_private.tills(
 id uuid primary key,
 shop uuid not null references public.shops,
 branch text not null,
 operator uuid not null,
 opened timestamptz not null default clock_timestamp(),
 state text not null default 'open' check(state in ('open','submitted','approved','recount')),
 revision int not null default 1
);
create unique index one_open_till on emilock_private.tills(shop,operator) where state='open';
create index till_branch on emilock_private.tills(shop,branch,opened desc);
create table emilock_private.till_events(
 till uuid not null references emilock_private.tills,
 revision int not null,
 kind text not null check(kind in ('open','collection','reversal','expense','refund','add','remove','submit','approve','reopen')),
 amount bigint not null check(amount between -9007199254740991 and 9007199254740991),
 actor uuid not null,
 at_time timestamptz not null default clock_timestamp(),
 note text not null check(length(note)<=500),
 entry_id uuid unique references public.entries,
 primary key(till,revision)
);
revoke all on emilock_private.tills,emilock_private.till_events from public,anon,authenticated;

create function emilock_private.record_till_entry() returns trigger
language plpgsql security definer set search_path='' as $$
declare current_till emilock_private.tills;
begin
 if coalesce((select payment_mode from public.entries where id=new.undo),new.payment_mode)<>'cash' then return new; end if;
 update emilock_private.tills set revision=revision+1
 where shop=new.shop and operator=new.actor and state='open' returning * into current_till;
 if found then
   insert into emilock_private.till_events(till,revision,kind,amount,actor,note,entry_id)
   values(current_till.id,current_till.revision,case when new.undo is null then 'collection' else 'reversal' end,
     new.amount,new.actor,left(new.ref,500),new.id);
 end if;
 return new;
end $$;
create trigger record_till_entry after insert on public.entries
for each row execute function emilock_private.record_till_entry();

create function emilock_private.cash_shift(p_shop uuid,p_branch text,p_action text,p_id uuid,p_revision int,p_amount bigint,p_note text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 staff text;
 t emilock_private.tills;
 expected bigint;
 v_note text:=trim(coalesce(p_note,''));
 v_amount bigint:=coalesce(p_amount,0);
begin
 select role into staff from public.members where actor=auth.uid() and shop=p_shop;
 if (auth.jwt()->>'aal') is distinct from 'aal2' or coalesce(staff,'') not in ('owner','cashier')
 then raise exception 'Forbidden' using errcode='42501'; end if;
 if not exists(select 1 from public.shops where id=p_shop and p_branch=any(branches))
 then raise exception 'Unknown shop branch'; end if;
 if p_action is null or p_action not in ('list','open','add','remove','refund','expense','submit','approve','reopen')
 then raise exception 'Invalid action'; end if;
 if p_action not in ('list','approve','reopen') and (p_amount is null or p_amount<0 or p_amount>9007199254740991)
 then raise exception 'Invalid amount'; end if;
 if p_action='open' then
   insert into emilock_private.tills(id,shop,branch,operator) values(p_id,p_shop,p_branch,auth.uid()) returning * into t;
 elsif p_action<>'list' then
   select * into t from emilock_private.tills where shop=p_shop and branch=p_branch and id=p_id for update;
   if not found or (staff<>'owner' and t.operator<>auth.uid()) then raise exception 'Forbidden' using errcode='42501'; end if;
   if t.revision is distinct from p_revision then raise exception 'Shift changed. Reload before continuing.'; end if;
   if p_action in ('approve','reopen') then
     if staff<>'owner' or (p_action='approve' and t.operator=auth.uid()) then raise exception 'Independent owner required' using errcode='42501'; end if;
     if p_action='approve' and t.state<>'submitted' then raise exception 'Submit a count first'; end if;
     if p_action='reopen' and (t.state not in ('submitted','approved') or length(v_note)<3) then raise exception 'Reopening requires a closed count and a reason'; end if;
     v_amount:=0;
   else
     if t.operator<>auth.uid() or t.state not in ('open','recount') then raise exception 'Shift unavailable'; end if;
     if p_action='submit' then
       select coalesce(sum(amount),0) into expected from emilock_private.till_events
         where till=t.id and kind not in ('submit','approve','reopen');
       if v_amount<>expected and length(v_note)<3 then raise exception 'Explain the variance'; end if;
     else
       if v_amount=0 or length(v_note)<3 then raise exception 'Enter a positive amount and a reason'; end if;
       if p_action in ('remove','refund','expense') then v_amount:=-v_amount; end if;
     end if;
   end if;
   update emilock_private.tills set revision=revision+1,state=case p_action
     when 'submit' then 'submitted' when 'approve' then 'approved' when 'reopen' then 'recount' else state end
     where id=t.id returning * into t;
 end if;
 if p_action<>'list' then
   insert into emilock_private.till_events(till,revision,kind,amount,actor,note)
     values(t.id,t.revision,p_action,v_amount,auth.uid(),v_note);
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by x.opened desc),'[]'::jsonb) from (
  select a.id,a.opened,a.operator,a.operator=auth.uid() as mine,a.state,a.revision,
    (select jsonb_agg(to_jsonb(e) order by e.revision) from emilock_private.till_events e where e.till=a.id) as events
  from emilock_private.tills a where a.shop=p_shop and a.branch=p_branch and (staff='owner' or a.operator=auth.uid())
  order by (a.state='approved'),a.opened desc limit 50
 ) x);
end $$;
create function public.cash_shift(p_shop uuid,p_branch text,p_action text,p_id uuid default null,p_revision int default null,p_amount bigint default null,p_note text default '')
returns jsonb language sql security invoker set search_path='' as $$
 select emilock_private.cash_shift(p_shop,p_branch,p_action,p_id,p_revision,p_amount,p_note)
$$;
revoke execute on function public.cash_shift,emilock_private.cash_shift from public,anon;
grant execute on function public.cash_shift,emilock_private.cash_shift to authenticated;
