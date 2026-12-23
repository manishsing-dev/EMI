-- Enable Device Owner PARTIAL_RESTRICT / FULL_RESTRICT command issuance and ACK
-- while keeping DPD (30/60), formal notice, dispute hold, zero-balance, voided
-- agreement, and enrollment-token safety checks intact.
-- ring_phone, locate_device, and background location inserts remain blocked.

create or replace function emilock_private.guard_assistance_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.action in ('ring_phone', 'locate_device') then
    raise exception 'This device operation is currently unavailable' using errcode = '0A000';
  end if;
  if new.action = 'stop_ring' and not exists (
    select 1
    from emilock_private.device_enrollment_tokens t
    join public.device_heartbeats h on (h.shop, h.loan) = (t.shop, t.loan)
    join public.agreements a on (a.shop, a.id) = (t.shop, t.loan)
    where t.shop = new.shop and t.loan = new.loan and t.expires_at > now()
      and a.voided_at is null and h.recorded_at >= now() - interval '30 minutes'
      and not exists (select 1 from emilock_private.release_receipts r where r.loan = t.loan)
  ) then
    raise exception 'Device has no recent verified enrollment check-in' using errcode = '22023';
  end if;
  return new;
end $$;

revoke all on function emilock_private.guard_assistance_request() from public, anon, authenticated;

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
  agr_row public.agreements%rowtype;
begin
  if p_status = 'ACKED' and exists (
    select 1 from emilock_private.release_receipts
    where loan = p_agreement and command_id = p_command_id
      and token_digest = encode(pg_catalog.sha256(convert_to(trim(coalesce(p_enrollment_token, '')), 'UTF8')), 'hex')
  ) then return; end if;

  if p_status is null or p_status not in ('ACKED', 'FAILED') then
    raise exception 'Invalid ACK status' using errcode = '22023';
  end if;

  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  select * into agr_row
  from public.agreements
  where shop = caller.shop and id = p_agreement
  for update;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  perform 1 from emilock_private.device_enrollment_tokens t
  where t.loan = p_agreement
    and t.token_sha256 = encode(pg_catalog.sha256(convert_to(trim(p_enrollment_token), 'UTF8')), 'hex')
    and t.expires_at > now()
  for update;
  if not found then raise exception 'Credential changed' using errcode = '42501'; end if;

  select * into cmd_row
  from public.device_commands
  where shop = caller.shop and loan = p_agreement and id = p_command_id and device = caller.device;
  if not found then raise exception 'Unknown command' using errcode = '22023'; end if;

  -- Narrow exception: voided agreements may ONLY acknowledge an authorized RELEASE_DEVICE command.
  if agr_row.voided_at is not null and cmd_row.command_type <> 'RELEASE_DEVICE' then
    raise exception 'Agreement unavailable' using errcode = '42501';
  end if;

  if cmd_row.status = p_status then return; end if;
  if cmd_row.status <> 'DELIVERED' then
    raise exception 'Command is not awaiting confirmation' using errcode = '22023';
  end if;

  if p_status = 'ACKED' and cmd_row.command_type = 'RELEASE_DEVICE' then
    if agr_row.voided_at is not null then
      if coalesce((select sum(e.amount) from public.entries e where e.shop = caller.shop and e.loan = p_agreement), 0) <> 0 then
        raise exception 'Voided agreement has non-zero net payments. Review release manually.' using errcode = '22023';
      end if;
    elsif (select balance from emilock_private.loan_compliance_snapshot(caller.shop, p_agreement)) is distinct from 0 then
      raise exception 'Settlement changed. Review release manually.' using errcode = '22023';
    end if;
  end if;

  if cmd_row.idempotency_key like 'ctrl:%' then
    perform 1 from public.device_control_commands
    where shop = caller.shop and loan = p_agreement
      and 'ctrl:' || id::text = cmd_row.idempotency_key and status = 'pending'
    for update;
    if not found then raise exception 'Request no longer active' using errcode = '22023'; end if;
  end if;

  update public.device_commands
  set status = p_status,
      acked_at = case when p_status = 'ACKED' then now() else acked_at end,
      failed_reason = case when p_status = 'FAILED' then nullif(trim(coalesce(p_failed_reason, '')), '') else null end
  where shop = caller.shop and loan = p_agreement and id = p_command_id and status = 'DELIVERED'
  returning * into cmd_row;
  if not found then raise exception 'Delivery changed'; end if;

  if p_status = 'ACKED' then
    update public.device_sla_events
    set unlock_acked_at = coalesce(unlock_acked_at, now())
    where command_id = cmd_row.id;

    if cmd_row.idempotency_key like 'ctrl:%' then
      update public.device_control_commands
      set status = 'completed', completed_at = now(), completion_source = 'device_ack'
      where shop = caller.shop and id = substring(cmd_row.idempotency_key from 6)::uuid
        and status = 'pending';
    end if;
  end if;

  if p_status = 'FAILED' then
    update public.device_control_commands
    set status = 'cancelled', completion_source = 'failed'
    where shop = caller.shop and loan = p_agreement and 'ctrl:' || id::text = cmd_row.idempotency_key and status = 'pending';
    if cmd_row.command_type = 'RELEASE_DEVICE' then
      update public.agreements set release_status = 'failed' where shop = caller.shop and id = p_agreement;
    end if;
  elsif cmd_row.command_type = 'RELEASE_DEVICE' then
    insert into emilock_private.release_receipts(command_id, loan, token_digest)
      select cmd_row.id, p_agreement, t.token_sha256
      from emilock_private.device_enrollment_tokens t
      where t.loan = p_agreement
    on conflict (command_id) do nothing;
    update public.agreements
    set enrollment_token_expires_at = now(),
        release_status = 'confirmed',
        release_confirmed_at = coalesce(release_confirmed_at, now())
    where shop = caller.shop and id = p_agreement;
    delete from emilock_private.device_enrollment_tokens where loan = p_agreement;
    update public.device_commands
    set status = 'FAILED', failed_reason = 'Management released'
    where loan = p_agreement and status in ('QUEUED', 'DELIVERED');
  end if;

  perform emilock_private.write_compliance_audit(
    caller.shop, p_agreement, 'device', 'device_command.' || lower(p_status),
    null, emilock_private.derive_compliance_state(caller.shop, p_agreement),
    jsonb_build_object('command_id', cmd_row.id, 'command_type', cmd_row.command_type, 'failed_reason', cmd_row.failed_reason)
  );
end $$;

revoke all on function emilock_private.device_ack_command(uuid, uuid, text, text, text) from public, anon, authenticated;
