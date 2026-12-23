-- Migration: Add RING_PHONE / STOP_RING commands and enable verified Device Owner lock/unlock ACKs.

-- 1. Extend action CHECK on public.device_control_commands
alter table public.device_control_commands
  drop constraint if exists device_control_commands_action_check;
alter table public.device_control_commands
  add constraint device_control_commands_action_check check (action in (
    'request_partial_restriction',
    'request_full_restriction',
    'restore_access',
    'release_permanently',
    'ring_phone',
    'stop_ring'
  ));

-- 2. Extend command_type CHECK on public.device_commands
alter table public.device_commands
  drop constraint if exists device_commands_command_type_check;
alter table public.device_commands
  add constraint device_commands_command_type_check check (command_type in (
    'REMIND',
    'PARTIAL_RESTRICT',
    'FULL_RESTRICT',
    'UNLOCK',
    'RELEASE_DEVICE',
    'RING_PHONE',
    'STOP_RING'
  ));

-- 3. Exclude ring/stop_ring alerts from active_tier calculation
create or replace function emilock_private.loan_compliance_snapshot(p_shop uuid, p_loan uuid)
returns table (
  balance bigint,
  dpd int,
  overdue_amount bigint,
  on_hold boolean,
  active_tier text,
  has_partial_notice boolean,
  has_full_advance_notice boolean,
  full_notice_ready_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with today_ist as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ),
  paid as (
    select coalesce(sum(e.amount), 0)::bigint as amount
    from public.entries e
    where e.shop = p_shop and e.loan = p_loan
  ),
  plan as (
    select
      i.due,
      i.amount,
      sum(i.amount) over (order by i.seq) as cum_due
    from public.installments i
    where i.shop = p_shop and i.loan = p_loan
  ),
  unpaid as (
    select
      p.due,
      greatest(0, least(p.amount, p.cum_due - (select amount from paid)))::bigint as remaining
    from plan p
    where p.cum_due > (select amount from paid)
  ),
  latest_cmd as (
    select c.action
    from public.device_control_commands c
    where c.shop = p_shop and c.loan = p_loan
      and c.status <> 'cancelled'
      and c.action not in ('ring_phone', 'stop_ring')
    order by c.seq desc
    limit 1
  ),
  earliest_full_notice as (
    select min(n.sent_at) + interval '7 days' as ready_at
    from public.device_control_notices n
    where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'full_advance_notice'
  )
  select
    coalesce((select sum(remaining) from unpaid), 0)::bigint,
    coalesce(greatest(0, ((select d from today_ist) - (select min(due) from unpaid))::int), 0),
    coalesce((select sum(remaining) from unpaid where due < (select d from today_ist)), 0)::bigint,
    exists (
      select 1 from public.cases x
      where x.shop = p_shop and x.loan = p_loan and x.resolution is null
    ),
    case (select action from latest_cmd)
      when 'request_partial_restriction' then 'partial'
      when 'request_full_restriction' then 'full'
      when 'release_permanently' then 'released'
      else 'unrestricted'
    end,
    exists (
      select 1 from public.device_control_notices n
      where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'partial_notice'
    ),
    exists (
      select 1 from public.device_control_notices n
      where n.shop = p_shop and n.loan = p_loan
        and n.notice_type = 'full_advance_notice'
        and n.sent_at <= now() - interval '7 days'
    ),
    (select ready_at from earliest_full_notice);
$$;

-- 4. Mirror ring_phone / stop_ring actions into public.device_commands
create or replace function emilock_private.mirror_control_command()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  cmd_type text;
  trig_type text;
  role_name text := coalesce((select m.role from public.members m where m.shop = new.shop and m.actor = auth.uid()), 'system');
begin
  cmd_type := case new.action
    when 'request_partial_restriction' then 'PARTIAL_RESTRICT'
    when 'request_full_restriction' then 'FULL_RESTRICT'
    when 'restore_access' then 'UNLOCK'
    when 'release_permanently' then 'RELEASE_DEVICE'
    when 'ring_phone' then 'RING_PHONE'
    when 'stop_ring' then 'STOP_RING'
  end;
  trig_type := case
    when new.action = 'release_permanently' then 'closure'
    when new.action = 'restore_access' and new.reason ilike '%dispute%' then 'dispute'
    when new.action = 'restore_access' and new.reason ilike '%payment%' then 'payment'
    when new.action = 'restore_access' then 'manual_restore'
    else null
  end;
  perform emilock_private.enqueue_device_command(
    new.shop,
    new.loan,
    new.device,
    cmd_type,
    'ctrl:' || new.id::text,
    jsonb_build_object('reason', new.reason, 'sla_due_at', new.sla_due_at),
    trig_type,
    null,
    emilock_private.derive_compliance_state(new.shop, new.loan),
    role_name
  );
  return null;
end $$;

-- 5. Allow owner to issue ring_phone / stop_ring anytime for an active agreement
create or replace function emilock_private.issue_device_control_command(
  p_shop uuid,
  p_loan uuid,
  p_action text,
  p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  loan_device uuid;
  snap record;
  cmd_id uuid;
  sla timestamptz := null;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_action not in (
    'request_partial_restriction',
    'request_full_restriction',
    'restore_access',
    'release_permanently',
    'ring_phone',
    'stop_ring'
  ) or coalesce(length(trim(p_reason)), 0) not between 3 and 500
  then raise exception 'Invalid control command' using errcode = '22023'; end if;

  select a.device into loan_device
  from public.agreements a
  where a.shop = p_shop and a.id = p_loan
  for update;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  select * into snap from emilock_private.loan_compliance_snapshot(p_shop, p_loan);

  if snap.active_tier = 'released' and p_action not in ('release_permanently', 'stop_ring') then
    raise exception 'Device has already been permanently released' using errcode = 'EM108';
  end if;

  if p_action = 'request_partial_restriction' then
    if snap.on_hold then
      raise exception 'Restrictions are blocked while a dispute is open' using errcode = 'EM101';
    end if;
    if snap.balance <= 0 then
      raise exception 'Agreement is fully paid' using errcode = 'EM102';
    end if;
    if snap.dpd < 30 then
      raise exception 'Partial restrictions are prohibited before 30 days past due' using errcode = 'EM103';
    end if;
    if not snap.has_partial_notice then
      raise exception 'Record a formal partial default notice before restricting' using errcode = 'EM104';
    end if;
  elsif p_action = 'request_full_restriction' then
    if snap.on_hold then
      raise exception 'Restrictions are blocked while a dispute is open' using errcode = 'EM101';
    end if;
    if snap.balance <= 0 then
      raise exception 'Agreement is fully paid' using errcode = 'EM102';
    end if;
    if snap.dpd < 60 then
      raise exception 'Full restrictions are prohibited before 60 days past due' using errcode = 'EM105';
    end if;
    if not snap.has_full_advance_notice then
      raise exception 'A 7-day advance notice is required before full restriction' using errcode = 'EM106';
    end if;
  elsif p_action = 'restore_access' then
    sla := now() + interval '1 hour';
  elsif p_action = 'release_permanently' then
    if snap.balance > 0 then
      raise exception 'Permanent release requires zero remaining balance' using errcode = 'EM107';
    end if;
    sla := now() + interval '1 hour';
  end if;

  -- Cancel previous pending command of the same family (don't wipe a lock request when ringing, or vice versa).
  if p_action in ('ring_phone', 'stop_ring') then
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action in ('ring_phone', 'stop_ring');
  else
    update public.device_control_commands
    set status = 'cancelled'
    where shop = p_shop and loan = p_loan and status = 'pending' and action not in ('ring_phone', 'stop_ring');
  end if;

  insert into public.device_control_commands(shop, loan, device, action, status, reason, sla_due_at, actor)
  values (p_shop, p_loan, loan_device, p_action, 'pending', trim(p_reason), sla, auth.uid())
  returning id into cmd_id;

  return cmd_id;
end $$;

-- 6. Allow Device Owner handsets to ACK PARTIAL_RESTRICT / FULL_RESTRICT / RING_PHONE / STOP_RING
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
