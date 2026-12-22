-- FCM carries only a random delivery id and a constant wake-up hint.
create table emilock_private.push_tokens(
 loan uuid primary key references public.agreements,
 token text not null check(length(token) between 20 and 4096),
 updated_at timestamptz not null default now()
);
create table emilock_private.push_jobs(
 id uuid primary key default gen_random_uuid(),
 shop uuid not null, loan uuid not null,
 foreign key(shop,loan) references public.agreements(shop,id),
 reason text not null check(reason in ('payment','command','manual','dispute')),
 requested timestamptz not null default now(),
 state text not null default 'waiting' check(state in ('waiting','sending','accepted','synced','failed','expired')),
 attempts int not null default 0,
 next_attempt timestamptz not null default now(),
 claim uuid, token_version timestamptz, accepted_at timestamptz, synced_at timestamptz, error_code text
);
revoke all on emilock_private.push_tokens,emilock_private.push_jobs from public,anon,authenticated;
create index pending_push on emilock_private.push_jobs(next_attempt) where state in ('waiting','sending');
create index recent_push on emilock_private.push_jobs(shop,requested desc);
create index loan_push on emilock_private.push_jobs(loan,state);
create trigger push_changed after insert or update on emilock_private.push_jobs
 for each row execute function emilock_private.signal_workspace('devices');

create function emilock_private.push_event() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='device_enrollment_tokens' then
   delete from emilock_private.push_tokens where loan=old.loan;
   update emilock_private.push_jobs set state='expired',error_code='CREDENTIAL_RETIRED'
    where loan=old.loan and state in ('waiting','sending');
   return null;
 end if;
 if exists(select 1 from emilock_private.device_enrollment_tokens where loan=new.loan and expires_at>now()) then
   insert into emilock_private.push_jobs(shop,loan,reason)
    values(new.shop,new.loan,tg_argv[0]);
 end if;
 return null;
end $$;
create trigger push_payment after insert on public.entries for each row execute function emilock_private.push_event('payment');
create trigger push_command after insert on public.device_commands for each row execute function emilock_private.push_event('command');
create trigger push_dispute after insert or update on public.cases for each row execute function emilock_private.push_event('dispute');
create trigger retire_push_token after delete or update of token_sha256 on emilock_private.device_enrollment_tokens
 for each row execute function emilock_private.push_event();

create function public.device_push(p_agreement uuid,p_enrollment_token text,p_token text default null,p_ack uuid default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from emilock_private.device_enrollment_tokens t where t.loan=p_agreement and t.expires_at>now()
  and t.token_sha256=encode(sha256(convert_to(trim(p_enrollment_token),'UTF8')),'hex') for share;
 if not found then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_ack is not null then
   update emilock_private.push_jobs set state='synced',synced_at=coalesce(synced_at,now()),error_code=null
    where id=p_ack and loan=p_agreement and state in ('sending','accepted','synced');
   if not found then raise exception 'Delivery unavailable' using errcode='22023'; end if;
 elsif p_token='' then
   delete from emilock_private.push_tokens where loan=p_agreement;
 elsif p_token is not null and length(p_token) between 20 and 4096 and p_token !~ '[[:space:]]' then
   insert into emilock_private.push_tokens(loan,token) values(p_agreement,p_token)
   on conflict(loan) do update set token=excluded.token,updated_at=clock_timestamp()
     where emilock_private.push_tokens.token<>excluded.token;
 else raise exception 'Invalid registration' using errcode='22023'; end if;
end $$;
revoke execute on function public.device_push from public;
grant execute on function public.device_push to anon,authenticated;

create function public.push_console(p_shop uuid,p_request uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
   select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_request is not null then
   perform 1 from public.agreements a join emilock_private.device_enrollment_tokens t on t.loan=a.id
   join emilock_private.push_tokens pt on pt.loan=a.id
   where a.shop=p_shop and a.id=p_request and a.voided_at is null and t.expires_at>now() for update of a;
   if not found then raise exception 'Active device registration required'; end if;
   if exists(select 1 from emilock_private.push_jobs where loan=p_request and reason='manual' and requested>now()-interval '1 minute')
   then raise exception 'Wait one minute before requesting another sync'; end if;
   insert into emilock_private.push_jobs(shop,loan,reason) values(p_shop,p_request,'manual');
   perform emilock_private.write_compliance_audit(p_shop,p_request,'owner','device.sync_requested',null,null,'{}');
 end if;
 return jsonb_build_object('registered',coalesce((select jsonb_agg(t.loan) from emilock_private.push_tokens pt
    join emilock_private.device_enrollment_tokens t on t.loan=pt.loan where t.shop=p_shop and t.expires_at>now()),'[]'),
   'deliveries',coalesce((select jsonb_agg(to_jsonb(x) order by requested desc) from (
     select id,loan,reason,requested,state,attempts,next_attempt,accepted_at,synced_at,error_code
     from emilock_private.push_jobs where shop=p_shop order by requested desc limit 50
   ) x),'[]'));
end $$;
revoke execute on function public.push_console from public,anon;
grant execute on function public.push_console to authenticated;

create function public.claim_push() returns jsonb language plpgsql security definer set search_path='' as $$
declare j emilock_private.push_jobs; pt emilock_private.push_tokens;
begin
 update emilock_private.push_jobs set state='expired',error_code='DELIVERY_TIMEOUT'
 where state in ('waiting','sending') and (requested<now()-interval '1 hour' or (attempts>=6 and next_attempt<=now()));
 select q.* into j from emilock_private.push_jobs q
 join emilock_private.push_tokens p on p.loan=q.loan
 join emilock_private.device_enrollment_tokens t on t.loan=q.loan and t.expires_at>now()
 where q.state in ('waiting','sending') and q.next_attempt<=now()
 order by q.requested limit 1 for update of q skip locked;
 if not found then return null; end if;
 select * into pt from emilock_private.push_tokens where loan=j.loan;
 update emilock_private.push_jobs set state='sending',attempts=attempts+1,claim=gen_random_uuid(),
    token_version=pt.updated_at,next_attempt=now()+interval '90 seconds'
 where id=j.id returning * into j;
 return jsonb_build_object('id',j.id,'claim',j.claim,'token',pt.token);
end $$;

create function public.finish_push(p_id uuid,p_claim uuid,p_result text)
returns void language plpgsql security definer set search_path='' as $$
declare j emilock_private.push_jobs;
begin
 select * into j from emilock_private.push_jobs where id=p_id and claim=p_claim and state='sending' for update;
 if not found then return; end if;
 if p_result='UNREGISTERED' then
   delete from emilock_private.push_tokens where loan=j.loan and updated_at=j.token_version;
 end if;
 update emilock_private.push_jobs set
   state=case when p_result='ACCEPTED' then 'accepted' when p_result='RETRY' and attempts<6 then 'waiting' else 'failed' end,
   accepted_at=case when p_result='ACCEPTED' then now() end,
   next_attempt=now()+make_interval(secs=>60*power(2,attempts-1)),
   error_code=case when p_result='ACCEPTED' then null when p_result in ('RETRY','UNREGISTERED','CONFIG') then p_result else 'REJECTED' end
 where id=j.id;
end $$;
revoke execute on function public.claim_push,public.finish_push from public,anon,authenticated;
do $$ begin
 if exists(select 1 from pg_roles where rolname='service_role') then
  grant execute on function public.claim_push,public.finish_push to service_role;
 end if;
end $$;
