-- Replicate only opaque invalidations. Business data must still be read under RLS/RPC checks.
create table public.workspace_signals(
 shop uuid not null references public.shops on delete cascade,
 topic text not null check(topic in ('portfolio','inventory','devices','cash','staff')),
 revision uuid not null default gen_random_uuid(),
 primary key(shop,topic)
);
alter table public.workspace_signals enable row level security;
revoke all on public.workspace_signals from public,anon,authenticated;
grant select on public.workspace_signals to authenticated;
create policy permitted_signal on public.workspace_signals for select to authenticated using (
 exists(select 1 from public.members m where m.shop=workspace_signals.shop and m.actor=(select auth.uid())
   and (m.role='owner' or (m.role='cashier' and topic<>'staff') or (m.role='clerk' and topic='inventory')))
);
-- A removed account can still receive its own opaque authorization change.
create table public.access_signals(
 actor uuid not null,shop uuid not null references public.shops on delete cascade,
 revision uuid not null default gen_random_uuid(),primary key(actor,shop)
);
alter table public.access_signals enable row level security;
revoke all on public.access_signals from public,anon,authenticated;
grant select on public.access_signals to authenticated;
create policy own_access_signal on public.access_signals for select to authenticated
 using(actor=(select auth.uid()) and (select auth.jwt()->>'aal')='aal2');

create function emilock_private.signal_workspace() returns trigger
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 target:=case when tg_op='DELETE' then old.shop else new.shop end;
 if tg_table_name='members' then
   insert into public.access_signals(actor,shop)
    values(case when tg_op='DELETE' then old.actor else new.actor end,target)
    on conflict(actor,shop) do update set revision=excluded.revision;
 end if;
 insert into public.workspace_signals(shop,topic) values(target,tg_argv[0])
 on conflict(shop,topic) do update set revision=excluded.revision;
 return null;
end $$;
revoke execute on function emilock_private.signal_workspace from public,anon,authenticated;

do $$
declare item record;
begin
 for item in select * from (values
   ('public.customers','portfolio'),('public.agreements','portfolio'),('public.entries','portfolio'),
   ('public.cases','portfolio'),('public.devices','inventory'),('public.device_commands','devices'),
   ('public.device_control_commands','devices'),('public.device_heartbeats','devices'),
   ('public.device_control_notices','devices'),('public.members','staff'),
   ('emilock_private.tills','cash'),('emilock_private.cash_closes','cash')
 ) as bindings(rel,topic) loop
   execute format('create trigger notify_workspace after insert or update or delete on %s for each row execute function emilock_private.signal_workspace(%L)',item.rel::regclass,item.topic);
 end loop;
 if exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables) then
   alter publication supabase_realtime add table public.workspace_signals,public.access_signals;
 end if;
end $$;

create index device_pending_by_shop on public.device_commands(shop,loan,status)
 where status in ('QUEUED','DELIVERED','FAILED');
create index management_receipt_loan on emilock_private.release_receipts(loan);

create function emilock_private.operations_summary(p_shop uuid,p_branch text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
    select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_branch is not null and not exists(select 1 from public.shops where id=p_shop and p_branch=any(branches))
 then raise exception 'Unknown branch' using errcode='22023'; end if;
 return (
   with scoped as materialized (
     select a.id,a.enrollment_status,h.recorded_at,h.applied_state,
       exists(select 1 from emilock_private.release_receipts r where r.loan=a.id) as released
     from public.agreements a join public.devices d on d.shop=a.shop and d.id=a.device
     left join lateral (select recorded_at,applied_state from public.device_heartbeats
       where shop=a.shop and loan=a.id order by recorded_at desc limit 1) h on true
     where a.shop=p_shop and a.voided_at is null and (p_branch is null or d.branch=p_branch)
   ), requests as (
     select count(*) filter(where c.status in ('QUEUED','DELIVERED')) as pending,
       count(*) filter(where c.status='FAILED' and c.queued_at>=now()-interval '24 hours') as failed
     from public.device_commands c join scoped a on a.id=c.loan
     where c.shop=p_shop and c.status in ('QUEUED','DELIVERED','FAILED')
   )
   select jsonb_build_object(
     'enrolled',count(*) filter(where enrollment_status in ('device_enrolled','verified') and not released),
     'noSignal',count(*) filter(where recorded_at is null and not released),
     'stale',count(*) filter(where recorded_at<now()-interval '30 minutes' and not released),
     'recent',count(*) filter(where recorded_at>=now()-interval '30 minutes' and not released),
     'released',count(*) filter(where released),
     'pending',(select pending from requests),'failed',(select failed from requests),
     'openShifts',(select count(*) from emilock_private.tills where shop=p_shop and state='open' and (p_branch is null or branch=p_branch)),
     'nextChange',min(recorded_at+interval '30 minutes') filter(where recorded_at>=now()-interval '30 minutes' and not released),
     'asOf',now()
   ) from scoped
 );
end $$;
create function public.operations_summary(p_shop uuid,p_branch text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select emilock_private.operations_summary(p_shop,p_branch)
$$;
revoke execute on function public.operations_summary,emilock_private.operations_summary from public,anon;
grant execute on function public.operations_summary,emilock_private.operations_summary to authenticated;
