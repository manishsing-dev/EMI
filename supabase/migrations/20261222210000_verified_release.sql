-- Customer logins are not device credentials. Retire the legacy status writer.
revoke execute on function public.report_device_dpc_status(uuid,text,text,text,uuid),
 emilock_private.report_device_dpc_status(uuid,text,text,text,uuid) from public,anon,authenticated;

create or replace function emilock_private.verify_device_caller(p_agreement uuid,p_enrollment_token text default null)
returns table(shop uuid,device uuid) language sql stable security definer set search_path='' as $$
 select t.shop,t.device from emilock_private.device_enrollment_tokens t
 join public.agreements a on (a.id,a.shop,a.device)=(t.loan,t.shop,t.device)
 where t.loan=p_agreement and t.expires_at>now()
 and t.token_sha256=encode(sha256(convert_to(trim(p_enrollment_token),'UTF8')),'hex')
$$;

-- Keep a receipt for idempotent retry after a lost response, never the bearer credential.
create table emilock_private.release_receipts(
 command_id uuid primary key references public.device_commands(id),
 loan uuid not null references public.agreements(id),
 token_digest text not null,
 confirmed_at timestamptz not null default now()
);
revoke all on emilock_private.release_receipts from public,anon,authenticated;

create or replace function emilock_private.derive_compliance_state(p_shop uuid, p_loan uuid)
returns text language sql stable security definer set search_path = '' as $$
  with snap as (
    select * from emilock_private.loan_compliance_snapshot(p_shop, p_loan)
  ),
  pending_unlock as (
    select exists (
      select 1 from public.device_control_commands cmd
      where cmd.shop = p_shop and cmd.loan = p_loan
        and cmd.status = 'pending'
        and cmd.action in ('restore_access', 'release_permanently')
    ) as yes
  )
  select case
    when exists(select 1 from emilock_private.release_receipts r where r.loan=p_loan and exists(select 1 from public.agreements a where a.shop=p_shop and a.id=r.loan)) then 'RELEASED_COMPLETED'
    when pu.yes then 'UNLOCK_PENDING'
    when snap.balance=0 then 'RELEASE_REVIEW_REQUIRED'
    when snap.active_tier in ('partial','full') then 'RESTRICTION_UNCONFIRMED'
    when snap.dpd >= 60 and (
      exists (
        select 1 from public.device_control_notices n
        where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'full_advance_notice'
      )
    ) then 'NOTICE_SENT_FULL'
    when snap.dpd >= 30 and snap.has_partial_notice then 'NOTICE_SENT_PARTIAL'
    when snap.dpd >= 1 then 'REMINDER_ONLY'
    else 'ACTIVE_UNRESTRICTED'
  end
  from snap cross join pending_unlock pu;
$$;

-- Do not deliver superseded commands. Restoration and release have no arbitrary timeout.
create function emilock_private.retire_control_delivery() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status='cancelled' or new.completion_source='admin_closed_unconfirmed' then
   update public.device_commands set status='FAILED',failed_reason='Request closed or superseded'
   where shop=new.shop and loan=new.loan and idempotency_key='ctrl:'||new.id::text
     and status in ('QUEUED','DELIVERED');
 end if;
 return new;
end $$;
create trigger retire_control_delivery after update on public.device_control_commands
for each row execute function emilock_private.retire_control_delivery();

create or replace function emilock_private.device_poll_commands(p_agreement uuid, p_enrollment_token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  rows_json jsonb;
begin
  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.device_control_commands set status='cancelled',completion_source='expired',completed_at=now()
    where loan=p_agreement and shop=caller.shop and status='pending'
      and action in ('request_partial_restriction','request_full_restriction')
      and requested_at<=now()-interval '1 hour';
  update public.device_commands c set status='FAILED',failed_reason='Inactive request'
  where c.loan=p_agreement and c.status in ('QUEUED','DELIVERED') and c.idempotency_key like 'ctrl:%'
    and not exists(select 1 from public.device_control_commands d where d.shop=c.shop and d.loan=c.loan
      and 'ctrl:'||d.id::text=c.idempotency_key and d.status='pending');

  update public.device_commands
  set status = 'DELIVERED', delivered_at = coalesce(delivered_at, now())
  where shop = caller.shop and loan = p_agreement and status = 'QUEUED';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id,
    'idempotency_key', c.idempotency_key,
    'command_type', c.command_type,
    'status', c.status,
    'payload', c.payload,
    'signature_sha256', c.signature_sha256,
    'queued_at', c.queued_at
  ) order by c.seq asc), '[]')
  into rows_json
  from public.device_commands c
  where c.shop = caller.shop and c.loan = p_agreement and c.status in ('QUEUED', 'DELIVERED');

  return rows_json;
end $$;

create or replace function emilock_private.device_ack_command(
  p_agreement uuid,
  p_command_id uuid,
  p_status text,
  p_failed_reason text default null,
  p_enrollment_token text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  cmd_row public.device_commands%rowtype;
begin
  if p_status='ACKED' and exists(
    select 1 from emilock_private.release_receipts where loan=p_agreement and command_id=p_command_id
    and token_digest=encode(sha256(convert_to(trim(p_enrollment_token),'UTF8')),'hex')
  ) then return; end if;
  if p_status is null or p_status not in ('ACKED', 'FAILED') then
    raise exception 'Invalid ACK status' using errcode = '22023';
  end if;
  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  perform 1 from public.agreements where shop=caller.shop and id=p_agreement and voided_at is null for update;
  if not found then raise exception 'Agreement unavailable' using errcode='42501'; end if;
  perform 1 from emilock_private.device_enrollment_tokens t where t.loan=p_agreement
    and t.token_sha256=encode(sha256(convert_to(trim(p_enrollment_token),'UTF8')),'hex')
    and t.expires_at>now() for update;
  if not found then raise exception 'Credential changed' using errcode='42501'; end if;
  select * into cmd_row from public.device_commands where shop=caller.shop and loan=p_agreement
    and id=p_command_id and device=caller.device;
  if not found then raise exception 'Unknown command' using errcode='22023'; end if;
  if cmd_row.status=p_status then return; end if;
  if cmd_row.status<>'DELIVERED' then raise exception 'Command is not awaiting confirmation' using errcode='22023'; end if;
  if p_status='ACKED' and cmd_row.command_type='RELEASE_DEVICE' and
      (select balance from emilock_private.loan_compliance_snapshot(caller.shop,p_agreement)) is distinct from 0 then
    raise exception 'Settlement changed. Review release manually.' using errcode='22023';
  end if;
  if p_status='ACKED' and cmd_row.command_type in ('PARTIAL_RESTRICT','FULL_RESTRICT') then
    raise exception 'Commercial provider unavailable' using errcode='42501';
  end if;
  if cmd_row.idempotency_key like 'ctrl:%' then
    perform 1 from public.device_control_commands where shop=caller.shop and loan=p_agreement
      and 'ctrl:'||id::text=cmd_row.idempotency_key and status='pending' for update;
    if not found then raise exception 'Request no longer active' using errcode='22023'; end if;
  end if;
  update public.device_commands
  set status = p_status,
      acked_at = case when p_status = 'ACKED' then now() else acked_at end,
      failed_reason = case when p_status = 'FAILED' then nullif(trim(coalesce(p_failed_reason, '')), '') else null end
  where shop = caller.shop and loan = p_agreement and id = p_command_id and status='DELIVERED'
  returning * into cmd_row;
  if not found then raise exception 'Delivery changed'; end if;

  if p_status = 'ACKED' then
    update public.device_sla_events
    set unlock_acked_at = coalesce(unlock_acked_at, now())
    where command_id = cmd_row.id;

    if cmd_row.idempotency_key like 'ctrl:%' then
      update public.device_control_commands
      set status = 'completed', completed_at = now(), completion_source='device_ack'
      where shop = caller.shop and id = substring(cmd_row.idempotency_key from 6)::uuid
        and status = 'pending';
    end if;
  end if;

  if p_status='FAILED' then
    update public.device_control_commands set status='cancelled',completion_source='failed'
      where shop=caller.shop and loan=p_agreement and 'ctrl:'||id::text=cmd_row.idempotency_key and status='pending';
  elsif cmd_row.command_type='RELEASE_DEVICE' then
    insert into emilock_private.release_receipts(command_id,loan,token_digest)
      select cmd_row.id,p_agreement,t.token_sha256 from emilock_private.device_enrollment_tokens t where t.loan=p_agreement;
    update public.agreements set enrollment_token_expires_at=now() where id=p_agreement;
    delete from emilock_private.device_enrollment_tokens where loan=p_agreement;
    update public.device_commands set status='FAILED',failed_reason='Management released'
      where loan=p_agreement and status in ('QUEUED','DELIVERED');
  end if;

  perform emilock_private.write_compliance_audit(
    caller.shop, p_agreement, 'device', 'device_command.' || lower(p_status),
    null, emilock_private.derive_compliance_state(caller.shop, p_agreement),
    jsonb_build_object('command_id', cmd_row.id, 'command_type', cmd_row.command_type, 'failed_reason', cmd_row.failed_reason)
  );
end $$;

create function emilock_private.reject_released_enrollment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from emilock_private.release_receipts where loan=new.loan) then
   raise exception 'Management already released' using errcode='22023';
 end if;
 return new;
end $$;
create trigger reject_released_enrollment before insert or update on emilock_private.device_enrollment_tokens
for each row execute function emilock_private.reject_released_enrollment();

-- A reversal can reopen a balance. Cancel only undelivered release instructions.
-- A confirmed release is terminal and must never re-enroll the customer.
create function emilock_private.cancel_unsettled_release() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.undo is not null then
   update public.device_control_commands d set status='cancelled',completion_source='cancelled',completed_at=now()
    where d.shop=new.shop and d.loan=new.loan and d.action='release_permanently' and d.status='pending'
      and exists(select 1 from public.device_commands c where c.idempotency_key='ctrl:'||d.id::text and c.status='QUEUED');
 end if;
 return new;
end $$;
create trigger cancel_unsettled_release after insert on public.entries
for each row execute function emilock_private.cancel_unsettled_release();

create or replace function emilock_private.record_device_return(
  p_shop uuid,
  p_device uuid,
  p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  active_loan uuid;
  snap record;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if coalesce(length(trim(p_reason)), 0) not between 3 and 500 then
    raise exception 'Return reason is required' using errcode = '22023';
  end if;
  select id into active_loan from public.agreements where shop = p_shop and device = p_device and voided_at is null for update;
  if found then
    select * into snap from emilock_private.loan_compliance_snapshot(p_shop, active_loan);
    if snap.balance > 0 then
      raise exception 'Cannot return device while loan balance remains unpaid' using errcode = 'EM110';
    end if;
    if not exists(select 1 from emilock_private.release_receipts where loan=active_loan) and
       (exists(select 1 from public.device_heartbeats where shop=p_shop and loan=active_loan)
        or exists(select 1 from public.agreements where id=active_loan and (enrollment_status in ('verified','device_enrolled') or enrollment_token_issued_at is not null))
        or exists(select 1 from public.device_management_status where loan=active_loan and enrollment_mode='device_owner_dpc')) then
      raise exception 'Confirm management release before recording this return' using errcode='22023';
    end if;
  end if;
  update public.devices
  set returned_at = now(), return_reason = trim(p_reason)
  where shop = p_shop and id = p_device and returned_at is null;
  if not found then raise exception 'Device unavailable' using errcode = '42501'; end if;
  perform emilock_private.write_compliance_audit(
    p_shop, active_loan, 'owner', 'inventory.returned', null, null,
    jsonb_build_object('device', p_device, 'reason', trim(p_reason))
  );
end $$;
