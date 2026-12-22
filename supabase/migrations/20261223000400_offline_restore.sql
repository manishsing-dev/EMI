create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create table emilock_private.restorations(
 id uuid primary key default gen_random_uuid(),shop uuid not null,loan uuid not null,
 foreign key(shop,loan) references public.agreements(shop,id),
 issued_by uuid not null,issued_at timestamptz not null default clock_timestamp(),
 expires bigint not null,reason text not null check(length(reason) between 5 and 500),
 redeemed_at timestamptz,unique(loan,expires)
);
revoke all on emilock_private.restorations from public,anon,authenticated;
create index restoration_history on emilock_private.restorations(shop,loan,issued_at desc);

-- Only a restoration proof is returned. No signing key leaves the private schema.
create function public.restoration_console(p_shop uuid,p_loan uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare secret text; deadline bigint; ticket text; issue uuid;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
  select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_reason is not null then
  if length(trim(p_reason)) not between 5 and 500 then raise exception 'Reason must be 5–500 characters'; end if;
  select token_sha256 into secret from emilock_private.device_enrollment_tokens
   where shop=p_shop and loan=p_loan and expires_at>clock_timestamp()+interval '10 minutes' for update;
  if not found or not exists(select 1 from public.device_heartbeats where shop=p_shop and loan=p_loan)
  then raise exception 'An active credential and device check-in are required'; end if;
  if exists(select 1 from emilock_private.restorations where loan=p_loan and issued_at>clock_timestamp()-interval '30 seconds')
  then raise exception 'Wait 30 seconds before issuing another code'; end if;
  deadline:=floor(extract(epoch from clock_timestamp()))::bigint+600;
  insert into emilock_private.restorations(shop,loan,issued_by,expires,reason)
    values(p_shop,p_loan,auth.uid(),deadline,trim(p_reason)) returning id into issue;
  ticket:=upper(lpad(to_hex(deadline),8,'0')||left(encode(extensions.hmac(
   convert_to('EMIGUARD-RESTORE-1:'||p_loan::text||':'||deadline::text,'UTF8'),decode(secret,'hex'),'sha256'),'hex'),16));
  perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner','restore.issued',null,null,
    jsonb_build_object('reference',issue,'reason',trim(p_reason),'expires',deadline));
 end if;
 return jsonb_build_object('ticket',ticket,'expires',deadline,'history',coalesce((
   select jsonb_agg(to_jsonb(x) order by issued_at desc) from (
    select id,issued_at,expires,reason,redeemed_at from emilock_private.restorations
    where shop=p_shop and loan=p_loan order by issued_at desc limit 20
   ) x),'[]'));
end $$;
revoke execute on function public.restoration_console from public,anon;
grant execute on function public.restoration_console to authenticated;

-- Device reports successful local restoration when connectivity returns. This is
-- receipt time, not a claim that the device was online before ticket expiry.
create function public.report_restoration(p_loan uuid,p_enrollment_token text,p_expires bigint)
returns void language plpgsql security definer set search_path='' as $$
declare t emilock_private.device_enrollment_tokens; issue uuid;
begin
 select * into t from emilock_private.device_enrollment_tokens where loan=p_loan and expires_at>now()
 and token_sha256=encode(sha256(convert_to(trim(p_enrollment_token),'UTF8')),'hex') for share;
 if not found then raise exception 'Forbidden' using errcode='42501'; end if;
 update emilock_private.restorations set redeemed_at=now() where shop=t.shop and loan=t.loan
 and expires=p_expires and issued_at>=t.created_at and redeemed_at is null returning id into issue;
 if found then
   perform emilock_private.write_compliance_audit(t.shop,p_loan,'device','restore.reported',null,null,
     jsonb_build_object('reference',issue));
 elsif not exists(select 1 from emilock_private.restorations where loan=p_loan and expires=p_expires and redeemed_at is not null)
 then raise exception 'Unknown issuance' using errcode='22023'; end if;
end $$;
revoke execute on function public.report_restoration from public;
grant execute on function public.report_restoration to anon,authenticated;
