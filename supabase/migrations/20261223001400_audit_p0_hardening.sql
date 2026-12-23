-- EMIGuard Corrective Hardening Migration (2026-12-23 Audit P0/P1 Remediation)
-- SAFETY: Strictly additive / CREATE OR REPLACE only. Preserves all business data and existing RPC signatures.
-- Family Guard strictly excluded. Commercial device restrictions remain disabled.

-- 1. Location consent columns (opt-in required; NULL = disabled by default)
alter table public.agreements
  add column if not exists location_consent_at timestamptz,
  add column if not exists location_consent_by uuid;

-- 2. Lock down public.device_locations table grants (RLS remains enabled)
revoke all on public.device_locations from public, anon, authenticated;
grant select on public.device_locations to authenticated;

-- Convert public.device_report_location wrapper from SECURITY DEFINER to SECURITY INVOKER
-- and enforce explicit customer opt-in consent before storing coordinates.
create or replace function emilock_private.device_report_location(
  p_agreement uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m real default null,
  p_source text default 'gps',
  p_enrollment_token text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  clean_source text;
  consented timestamptz;
begin
  if p_lat is null or p_lng is null or p_lat < -90 or p_lat > 90 or p_lng < -180 or p_lng > 180 then
    raise exception 'Invalid coordinates' using errcode = '22023';
  end if;
  if p_accuracy_m is not null and p_accuracy_m < 0 then
    raise exception 'Invalid accuracy' using errcode = '22023';
  end if;
  clean_source := case when lower(trim(coalesce(p_source, 'gps'))) in ('gps', 'network', 'fused', 'manual')
    then lower(trim(coalesce(p_source, 'gps'))) else 'gps' end;

  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  select a.location_consent_at into consented
  from public.agreements a
  where a.shop = caller.shop and a.id = p_agreement and a.voided_at is null;
  if consented is null then
    raise exception 'Location sharing is disabled (explicit customer opt-in required)' using errcode = '42501';
  end if;

  insert into public.device_locations(shop, loan, device, lat, lng, accuracy_m, source)
  values (caller.shop, p_agreement, caller.device, p_lat, p_lng, p_accuracy_m, clean_source);
end $$;

create or replace function public.device_report_location(
  p_agreement uuid,
  p_lat double precision,
  p_lng double precision,
  p_accuracy_m real default null,
  p_source text default 'gps',
  p_enrollment_token text default null
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.device_report_location(p_agreement, p_lat, p_lng, p_accuracy_m, p_source, p_enrollment_token);
$$;

-- 3. Fix device_ack_command:
--    (a) Restore migration #24 hard block rejecting PARTIAL_RESTRICT / FULL_RESTRICT ACKs while commercial provider is unavailable.
--    (b) Allow valid, authorized RELEASE_DEVICE ACK even when voided_at IS NOT NULL (fixes void_wrong_sale deadlock).
--    (c) Record confirmed release_status / release_confirmed_at on public.agreements.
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

  -- Restore migration #24 safety gate: block commercial restriction ACKs while provider is unavailable.
  if p_status = 'ACKED' and cmd_row.command_type in ('PARTIAL_RESTRICT', 'FULL_RESTRICT') then
    raise exception 'Commercial provider unavailable' using errcode = '22023';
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

-- 4. Fix void_wrong_sale:
--    (a) Reject voiding when an open return_cases row exists.
--    (b) Do NOT set devices.sold = false while enrolled device release remains unconfirmed.
create or replace function emilock_private.void_wrong_sale(
  p_shop uuid,
  p_loan uuid,
  p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_agr public.agreements%rowtype;
  v_paid bigint;
  v_open_cases int;
  v_open_returns int;
  v_inv_enabled boolean := true;
  v_has_enrollment boolean := false;
  v_release_confirmed boolean := false;
  v_rel_ref text := 'REL-' || upper(left(p_loan::text, 8));
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'Reason must be between 5 and 500 characters' using errcode = '22023';
  end if;

  select inventory_integration_enabled into v_inv_enabled
  from public.shops where id = p_shop;

  select * into v_agr
  from public.agreements
  where shop = p_shop and id = p_loan
  for update;

  if not found or v_agr.voided_at is not null then
    raise exception 'Active agreement not found or already voided' using errcode = '22023';
  end if;

  select coalesce(sum(amount), 0) into v_paid
  from public.entries
  where shop = p_shop and loan = p_loan;

  if v_paid <> 0 then
    raise exception 'Reverse all collected payments or record approved refund before voiding this agreement (net paid must be 0)' using errcode = '22023';
  end if;

  select count(*) into v_open_cases
  from public.cases
  where shop = p_shop and loan = p_loan and resolution is null;

  if v_open_cases > 0 then
    raise exception 'Resolve open disputes before voiding this agreement' using errcode = '22023';
  end if;

  select count(*) into v_open_returns
  from emilock_private.return_cases
  where shop = p_shop and loan = p_loan and state in ('requested', 'approved');

  if v_open_returns > 0 then
    raise exception 'Resolve open return/replacement cases before voiding this agreement' using errcode = '22023';
  end if;

  select (
    v_agr.enrollment_status in ('device_enrolled', 'verified')
    or exists (select 1 from public.device_heartbeats h where h.shop = p_shop and h.loan = p_loan)
    or exists (
      select 1 from public.device_management_status m
      where m.shop = p_shop and m.loan = p_loan and m.enrollment_mode = 'device_owner_dpc'
    )
  ) into v_has_enrollment;

  select (
    exists (
      select 1 from public.device_heartbeats h
      where h.shop = p_shop and h.loan = p_loan and h.applied_state = 'RELEASED_COMPLETED'
    )
    or exists (
      select 1 from emilock_private.release_receipts r
      where r.loan = p_loan
    )
  ) into v_release_confirmed;

  update public.device_control_commands
  set status = 'cancelled',
      completion_source = 'cancelled',
      provider_confirmed = false,
      completed_at = now()
  where shop = p_shop and loan = p_loan and status = 'pending' and action <> 'release_permanently';

  update public.device_commands
  set status = 'FAILED',
      failed_reason = 'Agreement voided by owner'
  where shop = p_shop and loan = p_loan and status in ('QUEUED', 'DELIVERED') and command_type <> 'RELEASE_DEVICE';

  update emilock_private.enrollment_qr_sessions
  set status = 'revoked',
      revoked_at = now()
  where shop = p_shop and loan = p_loan and status = 'issued';

  if v_has_enrollment and not v_release_confirmed then
    if not exists (
      select 1 from public.device_control_commands
      where shop = p_shop and loan = p_loan and action = 'release_permanently' and status = 'pending'
    ) then
      insert into public.device_control_commands(
        shop, loan, device, action, status, reason, actor
      ) values (
        p_shop, p_loan, v_agr.device, 'release_permanently', 'pending',
        'Agreement voided — release device: ' || v_reason, auth.uid()
      );
    end if;

    update public.agreements
    set voided_at = now(),
        voided_by = auth.uid(),
        void_reason = v_reason,
        release_status = 'pending',
        release_reference = coalesce(release_reference, v_rel_ref),
        release_reason = 'Voided agreement — device release queued',
        release_requested_at = coalesce(release_requested_at, now())
    where shop = p_shop and id = p_loan;
  else
    delete from emilock_private.device_enrollment_tokens
    where shop = p_shop and loan = p_loan;

    update public.agreements
    set voided_at = now(),
        voided_by = auth.uid(),
        void_reason = v_reason,
        enrollment_token_expires_at = null,
        release_status = case when v_release_confirmed then 'confirmed' else 'not_requested' end,
        release_confirmed_at = case when v_release_confirmed then coalesce(release_confirmed_at, now()) else release_confirmed_at end
    where shop = p_shop and id = p_loan;
  end if;

  -- Keep inventory unavailable while device release remains unconfirmed (prevents resale of managed handset).
  if v_inv_enabled and (not v_has_enrollment or v_release_confirmed) then
    update public.devices
    set sold = false
    where shop = p_shop and id = v_agr.device;
  end if;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'agreement.voided',
    'active', 'voided',
    jsonb_build_object(
      'reason', v_reason,
      'customer', v_agr.customer,
      'device', v_agr.device,
      'inventory_updated', (v_inv_enabled and (not v_has_enrollment or v_release_confirmed)),
      'pending_device_release', (v_has_enrollment and not v_release_confirmed),
      'release_reference', v_rel_ref
    )
  );
end $$;

-- 5. Enforce mandatory AAL2 MFA on all 5 identified SECURITY DEFINER RPCs
--    (a) device_control_overview (also gates latest_location behind explicit location_consent_at)
create or replace function emilock_private.device_control_overview(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(item order by (item->>'dpd')::int desc, item->>'model' asc)
    from (
      select jsonb_build_object(
        'loan', a.id,
        'device', a.device,
        'brand', d.brand,
        'model', d.model,
        'serial_tail', d.serial_tail,
        'imei1_tail', d.imei1_tail,
        'imei2_tail', d.imei2_tail,
        'customer_name', c.name,
        'branch', d.branch,
        'balance', snap.balance,
        'dpd', snap.dpd,
        'overdue_amount', snap.overdue_amount,
        'on_hold', snap.on_hold,
        'active_tier', snap.active_tier,
        'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
        'location_consent_at', a.location_consent_at,
        'handover_signed', exists (
          select 1 from public.device_handovers h where h.shop = a.shop and h.loan = a.id
        ),
        'has_partial_notice', snap.has_partial_notice,
        'has_full_advance_notice', snap.has_full_advance_notice,
        'full_notice_ready_at', snap.full_notice_ready_at,
        'latest_heartbeat', (
          select jsonb_build_object(
            'applied_state', hb.applied_state,
            'app_version', hb.app_version,
            'battery_pct', hb.battery_pct,
            'network_type', hb.network_type,
            'recorded_at', hb.recorded_at
          )
          from public.device_heartbeats hb
          where hb.shop = a.shop and hb.loan = a.id
          order by hb.recorded_at desc
          limit 1
        ),
        'latest_location', case when a.location_consent_at is not null then (
          select jsonb_build_object(
            'lat', loc.lat,
            'lng', loc.lng,
            'accuracy_m', loc.accuracy_m,
            'source', loc.source,
            'recorded_at', loc.recorded_at
          )
          from public.device_locations loc
          where loc.shop = a.shop and loc.loan = a.id
          order by loc.recorded_at desc
          limit 1
        ) else null end,
        'pending_command', (
          select jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at
          )
          from public.device_control_commands cmd
          where cmd.shop = a.shop and cmd.loan = a.id and cmd.status = 'pending'
          order by cmd.seq desc
          limit 1
        ),
        'dpc_status', (
          select jsonb_build_object(
            'enrollment_mode', st.enrollment_mode,
            'applied_tier', st.applied_tier,
            'app_version', st.app_version,
            'last_checkin_at', st.last_checkin_at
          )
          from public.device_management_status st
          where st.shop = a.shop and st.loan = a.id
        ),
        'notices', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', n.id,
            'notice_type', n.notice_type,
            'channel', n.channel,
            'note', n.note,
            'sent_at', n.sent_at
          ) order by n.sent_at desc)
          from (
            select * from public.device_control_notices n2
            where n2.shop = a.shop and n2.loan = a.id
            order by n2.sent_at desc
            limit 10
          ) n
        ), '[]'),
        'commands', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'status', cmd.status,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at,
            'completed_at', cmd.completed_at
          ) order by cmd.seq desc)
          from (
            select * from public.device_control_commands cmd2
            where cmd2.shop = a.shop and cmd2.loan = a.id
            order by cmd2.seq desc
            limit 10
          ) cmd
        ), '[]')
      ) as item
      from public.agreements a
      join public.customers c on c.shop = a.shop and c.id = a.customer
      join public.devices d on d.shop = a.shop and d.id = a.device
      cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
      where a.shop = p_shop
    ) rows
  ), '[]');
end $$;

--    (b) device_sla_report (AAL2 + avoid paise truncation via exact numeric rounding)
create or replace function emilock_private.device_sla_report(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'loan', s.loan,
      'customer_name', c.name,
      'model', d.model,
      'trigger_type', s.trigger_type,
      'payment_realised_at', s.payment_realised_at,
      'unlock_queued_at', s.unlock_queued_at,
      'unlock_acked_at', s.unlock_acked_at,
      'elapsed_minutes', greatest(0, round(extract(epoch from (coalesce(s.unlock_acked_at, now()) - s.payment_realised_at)) / 60.0)::int),
      'sla_breached', coalesce(s.unlock_acked_at, now()) > (s.payment_realised_at + interval '1 hour'),
      'compensation_paise', least(
        (a.price - a.deposit),
        greatest(0, ceil(extract(epoch from (coalesce(s.unlock_acked_at, now()) - (s.payment_realised_at + interval '1 hour'))) / 3600.0)::bigint) * 25000
      ),
      'compensation_inr', round(least(
        (a.price - a.deposit),
        greatest(0, ceil(extract(epoch from (coalesce(s.unlock_acked_at, now()) - (s.payment_realised_at + interval '1 hour'))) / 3600.0)::bigint) * 25000
      )::numeric / 100.0, 2),
      'principal_inr', round((a.price - a.deposit)::numeric / 100.0, 2),
      'compliance_state', emilock_private.derive_compliance_state(s.shop, s.loan)
    ) order by s.unlock_queued_at desc)
    from public.device_sla_events s
    join public.agreements a on a.shop = s.shop and a.id = s.loan
    join public.customers c on c.shop = a.shop and c.id = a.customer
    join public.devices d on d.shop = a.shop and d.id = a.device
    where s.shop = p_shop
  ), '[]');
end $$;

--    (c) export_compliance_audit (AAL2)
create or replace function emilock_private.export_compliance_audit(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id,
      'seq', l.seq,
      'loan', l.loan,
      'actor_role', l.actor_role,
      'event_type', l.event_type,
      'from_state', l.from_state,
      'to_state', l.to_state,
      'details', l.details,
      'recorded_at', l.recorded_at
    ) order by l.seq desc)
    from (
      select * from public.compliance_audit_logs where shop = p_shop order by seq desc limit 500
    ) l
  ), '[]');
end $$;

--    (d) guarantor_overview (AAL2)
create or replace function emilock_private.guarantor_overview(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', g.id,
      'name', g.name,
      'phone_tail', g.phone_tail,
      'relation', g.relation,
      'consent_at', g.consent_at,
      'account_linked', exists (
        select 1 from emilock_private.guarantor_accounts ga where ga.shop = g.shop and ga.guarantor = g.id
      ),
      'invite_pending', exists (
        select 1 from emilock_private.guarantor_access_invites gi
        where gi.shop = g.shop and gi.guarantor = g.id and gi.expires_at > now()
      ),
      'loans', loans_data.items,
      'linked_count', jsonb_array_length(loans_data.items),
      'overdue_count', coalesce((
        select count(*) from jsonb_array_elements(loans_data.items) el where el->>'status' = 'Overdue'
      ), 0),
      'completed_count', coalesce((
        select count(*) from jsonb_array_elements(loans_data.items) el where el->>'status' = 'Completed'
      ), 0),
      'total_outstanding', coalesce((
        select sum((el->>'balance')::bigint) from jsonb_array_elements(loans_data.items) el
      ), 0)
    ) order by g.name asc)
    from public.guarantors g
    cross join lateral (
      select emilock_private.guarantor_loans_json(g.shop, g.id) as items
    ) loans_data
    where g.shop = p_shop
  ), '[]');
end $$;

--    (e) data_management_summary (AAL2 + expanded counts)
create or replace function emilock_private.data_management_summary(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return jsonb_build_object(
    'inventory_integration_enabled', coalesce((select inventory_integration_enabled from public.shops where id = p_shop), true),
    'customers_total', (select count(*) from public.customers where shop = p_shop),
    'agreements_total', (select count(*) from public.agreements where shop = p_shop),
    'agreements_voided', (select count(*) from public.agreements where shop = p_shop and voided_at is not null),
    'agreements_cancelled', (select count(*) from public.agreements where shop = p_shop and cancelled_at is not null),
    'agreements_archived', (select count(*) from public.agreements where shop = p_shop and archived_at is not null),
    'inventory_total', (select count(*) from public.devices where shop = p_shop),
    'enrollments_active', (
      select count(*) from public.agreements
      where shop = p_shop and voided_at is null and enrollment_status in ('device_enrolled', 'verified')
    ),
    'releases_pending', (
      select count(*) from public.agreements
      where shop = p_shop and release_status in ('requested', 'pending', 'processing')
    ),
    'releases_confirmed', (
      select count(*) from public.agreements
      where shop = p_shop and release_status = 'confirmed'
    ),
    'financial_documents_total', (select count(*) from public.financial_documents where shop = p_shop),
    'audit_logs_total', (select count(*) from public.compliance_audit_logs where shop = p_shop)
  );
end $$;

-- 6. Financial integrity: block new payments on return-closed or cancelled agreements
create or replace function public.check_entry() returns trigger language plpgsql security definer set search_path = '' as $$
declare balance bigint; original bigint;
begin
  if new.payment_mode = 'razorpay' and new.undo is null then
    if new.actor is not null or not exists (
      select 1 from emilock_private.payment_links l
      where l.shop = new.shop and l.loan = new.loan and l.amount = new.amount and l.status = 'issued'
        and l.payment_id is not null and l.entry_id is null and new.ref = 'RZP-' || upper(l.id::text)
    ) then raise exception 'Unverified gateway posting' using errcode = '42501'; end if;
  elsif new.undo is null and new.payment_mode = 'cash' and (auth.jwt()->>'aal') = 'aal2'
     and exists (
       select 1 from emilock_private.branch_staff b
       join public.agreements a on a.shop = b.shop
       join public.devices d on d.shop = b.shop and d.id = a.device and d.branch = b.branch
       where b.shop = new.shop and a.id = new.loan and b.actor = auth.uid() and not b.suspended and 'collect' = any(b.permissions)
     ) then
    null;
  elsif (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where actor = auth.uid() and shop = new.shop and
      (role = 'owner' or (role = 'cashier' and new.undo is null))
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  new.ref := upper(trim(new.ref));
  if new.undo is null then
    perform 1 from public.agreements
    where shop = new.shop and id = new.loan
      and voided_at is null and return_closed_at is null and cancelled_at is null
    for update;
  else
    perform 1 from public.agreements
    where shop = new.shop and id = new.loan
    for update;
  end if;
  if not found then raise exception 'Unavailable'; end if;

  select sum(amount) into balance from public.installments where loan = new.loan;
  select balance - coalesce(sum(amount), 0) into balance from public.entries where loan = new.loan;
  if new.undo is null then
    if new.amount <= 0 or new.amount > balance then raise exception 'Invalid payment'; end if;
  else
    select amount, payment_mode into original, new.payment_mode
    from public.entries where id = new.undo and loan = new.loan and undo is null;
    if original is null or new.amount <> -original or coalesce(trim(new.reason), '') = '' then
      raise exception 'Invalid reversal';
    end if;
  end if;
  return new;
end $$;

-- 7. Harden return_console: cap refund <= net_paid (not original sale price)
create or replace function public.return_console(p_shop uuid, p_action text default 'list', p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  staff text;
  a public.agreements;
  r emilock_private.return_cases;
  snap record;
  cash emilock_private.tills;
  note text := trim(coalesce(p_data->>'reason', ''));
  ref text := upper(trim(coalesce(p_data->>'reference', '')));
  method text := p_data->>'mode';
  replace_id uuid;
  original public.devices;
  net_paid bigint;
begin
  select role into staff from public.members where shop = p_shop and actor = auth.uid();
  if (auth.jwt()->>'aal') is distinct from 'aal2' or coalesce(staff, '') not in ('owner', 'cashier')
     or (staff <> 'owner' and p_action not in ('list', 'request'))
  then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('list', 'request', 'approve', 'reject', 'complete') then
    raise exception 'Invalid operation';
  end if;
  if p_action <> 'list' then
    if p_action = 'request' then
      select * into a from public.agreements
      where shop = p_shop and id = (p_data->>'loan')::uuid and voided_at is null and return_closed_at is null
      for update;
    else
      select * into r from emilock_private.return_cases where shop = p_shop and id = (p_data->>'id')::uuid for update;
      if not found then raise exception 'Case unavailable'; end if;
      select * into a from public.agreements
      where shop = p_shop and id = r.loan and voided_at is null and return_closed_at is null
      for update;
    end if;
    if not found then raise exception 'Agreement unavailable'; end if;
    select * into original from public.devices where shop = p_shop and id = a.device for update;
    select * into snap from emilock_private.loan_compliance_snapshot(p_shop, a.id);
    select coalesce(sum(amount), 0)::bigint into net_paid from public.entries where shop = p_shop and loan = a.id;

    if p_action <> 'complete' and length(note) not between 5 and 500 then
      raise exception 'Provide a reason (5–500 characters)';
    end if;
    if p_action = 'request' then
      if (p_data->>'verified') is distinct from 'true' or (p_data->>'device')::uuid is distinct from a.device
         or (p_data->>'customer')::uuid is distinct from a.customer then raise exception 'Verify customer and device'; end if;
      replace_id := nullif(p_data->>'replacement', '')::uuid;
      if replace_id is not null and (coalesce((p_data->>'refund')::bigint, -1) <> 0 or not exists (
        select 1 from public.devices where shop = p_shop and id = replace_id and not sold and archived_at is null and branch = original.branch
      )) then raise exception 'Choose an available same-branch replacement without a refund'; end if;
      if (p_data->>'refund')::bigint > (net_paid + a.deposit) then
        raise exception 'Refund exceeds total net paid amount (instalments + deposit)';
      end if;
      insert into emilock_private.return_cases(shop, loan, condition, reason, refund, replacement, submitted)
      values (p_shop, a.id, p_data->>'condition', note, (p_data->>'refund')::bigint, replace_id, auth.uid())
      returning * into r;
    elsif p_action in ('approve', 'reject') then
      if r.state <> 'requested' then raise exception 'Already reviewed'; end if;
      if r.submitted = auth.uid() and p_action = 'approve' then
        raise exception 'Independent approval required' using errcode = '42501';
      end if;
      if p_action = 'approve' then
        if snap.on_hold or snap.balance <> 0 then
          raise exception 'Resolve disputes and settle the balance before approval';
        end if;
        if original.returned_at is null then perform emilock_private.record_device_return(p_shop, a.device, r.reason); end if;
      end if;
      update emilock_private.return_cases
      set state = case when p_action = 'approve' then 'approved' else 'rejected' end,
          decided_by = auth.uid(), decided_at = now(), decision = note
      where id = r.id returning * into r;
    else
      if r.state <> 'approved' or snap.on_hold or snap.balance <> 0 then
        raise exception 'Verify approval, disputes and settlement';
      end if;
      if exists (select 1 from emilock_private.device_enrollment_tokens where loan = a.id)
         or (exists (select 1 from public.device_heartbeats where loan = a.id) and not exists (select 1 from emilock_private.release_receipts where loan = a.id))
      then raise exception 'Device removal confirmation required'; end if;
      if r.refund > (net_paid + a.deposit) then
        raise exception 'Refund exceeds eligible net paid amount';
      end if;
      if length(ref) not between 5 and 100 or coalesce(method, '') not in ('cash', 'upi', 'bank_transfer', 'handover')
         or (r.refund = 0) <> (method = 'handover') then raise exception 'Provide the correct payout method and unique reference'; end if;
      if method = 'cash' then
        update emilock_private.tills set revision = revision + 1
        where shop = p_shop and branch = original.branch and operator = auth.uid() and state = 'open'
        returning * into cash;
        if not found then raise exception 'Open your till at the original branch first'; end if;
        insert into emilock_private.till_events(till, revision, kind, amount, actor, note)
          values (cash.id, cash.revision, 'refund', -r.refund, auth.uid(), 'Return ' || r.id::text || ' · ' || ref);
      end if;
      if r.replacement is not null then
        update public.devices set sold = true where shop = p_shop and id = r.replacement and not sold and archived_at is null and branch = original.branch;
        if not found then raise exception 'Replacement no longer available'; end if;
      end if;
      update public.agreements set return_closed_at = now() where id = a.id;
      if r.condition = 'resalable' then
        update public.devices set sold = false, returned_at = null, return_reason = null where id = a.device;
      else
        update public.devices set archived_at = now() where id = a.device;
      end if;
      update emilock_private.return_cases
      set state = 'completed', completed_at = now(), completed_by = auth.uid(),
          payout_ref = ref, payout_mode = method
      where id = r.id returning * into r;
    end if;
    perform emilock_private.write_compliance_audit(
      p_shop, a.id, staff, 'return.' || r.state, null, null,
      jsonb_build_object('case', r.id, 'refund', r.refund, 'net_paid_plus_deposit', (net_paid + a.deposit),
        'condition', r.condition, 'reference', r.payout_ref, 'reason', note, 'replacement', r.replacement)
    );
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(x) order by opened desc), '[]')
    from (select c.*, c.submitted = auth.uid() as mine from emilock_private.return_cases c
          where c.shop = p_shop order by c.opened desc limit 100) x
  );
end $$;

-- 8. Harden cancel_agreement (cancel pending non-release commands) & archive_agreement (check release receipts)
create or replace function emilock_private.cancel_agreement(p_shop uuid, p_loan uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_agr public.agreements%rowtype;
  v_has_enrollment boolean := false;
  v_release_confirmed boolean := false;
  v_rel_ref text := 'REL-' || upper(left(p_loan::text, 8));
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'Cancellation reason must be between 5 and 500 characters' using errcode = '22023';
  end if;

  select * into v_agr from public.agreements where shop = p_shop and id = p_loan for update;
  if not found then raise exception 'Agreement not found' using errcode = '22023'; end if;
  if v_agr.cancelled_at is not null then
    return jsonb_build_object('ok', true, 'already_cancelled', true, 'release_status', v_agr.release_status);
  end if;

  update public.device_control_commands
  set status = 'cancelled', completion_source = 'cancelled', provider_confirmed = false, completed_at = now()
  where shop = p_shop and loan = p_loan and status = 'pending' and action <> 'release_permanently';

  update public.device_commands
  set status = 'FAILED', failed_reason = 'Agreement cancelled by owner'
  where shop = p_shop and loan = p_loan and status in ('QUEUED', 'DELIVERED') and command_type <> 'RELEASE_DEVICE';

  select (
    v_agr.enrollment_status in ('device_enrolled', 'verified')
    or exists (select 1 from public.device_heartbeats h where h.shop = p_shop and h.loan = p_loan)
    or exists (select 1 from public.device_management_status m where m.shop = p_shop and m.loan = p_loan and m.enrollment_mode = 'device_owner_dpc')
  ) into v_has_enrollment;

  select (
    exists (select 1 from public.device_heartbeats h where h.shop = p_shop and h.loan = p_loan and h.applied_state = 'RELEASED_COMPLETED')
    or exists (select 1 from emilock_private.release_receipts r where r.loan = p_loan)
  ) into v_release_confirmed;

  if v_has_enrollment and not v_release_confirmed then
    if not exists (
      select 1 from public.device_control_commands
      where shop = p_shop and loan = p_loan and action = 'release_permanently' and status = 'pending'
    ) then
      insert into public.device_control_commands(shop, loan, device, action, status, reason, actor)
      values (p_shop, p_loan, v_agr.device, 'release_permanently', 'pending', 'Agreement cancelled — release device: ' || v_reason, auth.uid());
    end if;
  end if;

  update public.agreements
  set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = v_reason,
      release_status = case when v_release_confirmed then 'confirmed' when v_has_enrollment then 'pending' else release_status end,
      release_reference = coalesce(release_reference, v_rel_ref),
      release_requested_at = case when v_has_enrollment and not v_release_confirmed then coalesce(release_requested_at, now()) else release_requested_at end
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'agreement.cancelled', 'active', 'cancelled',
    jsonb_build_object('reason', v_reason, 'pending_device_release', (v_has_enrollment and not v_release_confirmed))
  );

  return jsonb_build_object(
    'ok', true, 'agreement_id', p_loan,
    'release_status', case when v_release_confirmed then 'confirmed' when v_has_enrollment then 'pending' else 'not_requested' end,
    'release_reference', v_rel_ref
  );
end $$;

create or replace function emilock_private.archive_agreement(p_shop uuid, p_loan uuid, p_archive boolean, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_agr public.agreements%rowtype;
  v_open_cases int;
  v_paid bigint;
  v_total bigint;
  v_has_enrollment boolean := false;
  v_release_confirmed boolean := false;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if length(v_reason) < 5 or length(v_reason) > 500 then
    raise exception 'Reason must be between 5 and 500 characters' using errcode = '22023';
  end if;

  select * into v_agr from public.agreements where shop = p_shop and id = p_loan for update;
  if not found then raise exception 'Agreement not found' using errcode = '22023'; end if;

  if p_archive then
    select count(*) into v_open_cases from public.cases where shop = p_shop and loan = p_loan and resolution is null;
    if v_open_cases > 0 then
      raise exception 'Resolve open disputes before archiving this agreement' using errcode = '22023';
    end if;
    select coalesce(sum(amount), 0) into v_paid from public.entries where shop = p_shop and loan = p_loan;
    select coalesce(sum(amount), 0) into v_total from public.installments where shop = p_shop and loan = p_loan;
    if v_agr.voided_at is null and v_agr.cancelled_at is null and v_paid < v_total then
      raise exception 'Only settled, cancelled, or voided agreements can be archived' using errcode = '22023';
    end if;
    select (
      v_agr.enrollment_status in ('device_enrolled', 'verified')
      or exists (select 1 from public.device_heartbeats h where h.shop = p_shop and h.loan = p_loan)
    ) into v_has_enrollment;
    select exists (select 1 from emilock_private.release_receipts r where r.loan = p_loan)
      into v_release_confirmed;
    if v_has_enrollment and not v_release_confirmed and v_agr.release_status <> 'confirmed' then
      raise exception 'Complete verified device release before archiving an enrolled agreement' using errcode = '22023';
    end if;

    update public.agreements
    set archived_at = now(), archived_by = auth.uid(), archive_reason = v_reason
    where shop = p_shop and id = p_loan;
  else
    update public.agreements
    set archived_at = null, archived_by = null, archive_reason = null
    where shop = p_shop and id = p_loan;
  end if;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner',
    case when p_archive then 'agreement.archived' else 'agreement.restored' end,
    case when p_archive then 'active' else 'archived' end,
    case when p_archive then 'archived' else 'active' end,
    jsonb_build_object('reason', v_reason)
  );

  return jsonb_build_object('ok', true, 'agreement_id', p_loan, 'archived', p_archive);
end $$;

-- 9. Harden update_agreement_enrollment_status to also check emilock_private.release_receipts
create or replace function emilock_private.update_agreement_enrollment_status(
  p_shop uuid,
  p_loan uuid,
  p_status text,
  p_note text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  prev_status text;
  has_device_verification boolean := false;
  is_released boolean := false;
  clean_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_status not in (
    'pending_scan', 'qr_generated', 'device_enrolled', 'verified', 'failed_or_skipped_with_reason'
  ) then
    raise exception 'Invalid enrollment status' using errcode = '22023';
  end if;
  if p_status = 'failed_or_skipped_with_reason' and coalesce(length(clean_note), 0) < 3 then
    raise exception 'Provide a reason for skipped or failed enrollment' using errcode = '22023';
  end if;

  select a.enrollment_status into prev_status from public.agreements a where a.shop = p_shop and a.id = p_loan;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  select (
    exists (select 1 from emilock_private.release_receipts r where r.loan = p_loan)
    or exists (select 1 from public.device_heartbeats h where h.shop = p_shop and h.loan = p_loan and h.applied_state = 'RELEASED_COMPLETED')
  ) into is_released;
  if is_released and p_status <> prev_status then
    raise exception 'Cannot alter enrollment status after confirmed device release' using errcode = '22023';
  end if;

  if p_status = 'verified' then
    select exists (
      select 1 from public.device_heartbeats h
      where h.shop = p_shop and h.loan = p_loan and h.recorded_at >= now() - interval '7 days'
    ) into has_device_verification;
    if not has_device_verification then
      raise exception 'Verified status requires recent device check-in telemetry' using errcode = '22023';
    end if;
  end if;

  update public.agreements
  set enrollment_status = p_status, enrollment_note = clean_note
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'enrollment.status_updated', prev_status, p_status,
    jsonb_build_object('note', clean_note, 'manual_update', true)
  );
end $$;

-- 10. Harden sale_security_incidents (audit log) & security_incident_index (allowlist + offset cap)
create or replace function public.sale_security_incidents(p_shop uuid, p_loan uuid, p_kind text default null, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare latest text;
begin
  if auth.jwt()->>'aal' is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Owner MFA required' using errcode = '42501'; end if;
  perform 1 from public.agreements where shop = p_shop and id = p_loan for update;
  if not found then raise exception 'Sale unavailable'; end if;
  if p_kind is not null then
    if p_kind not in ('lost', 'stolen', 'recovered') then
      raise exception 'Invalid incident kind' using errcode = '22023';
    end if;
    select kind into latest from emilock_private.security_incidents
    where shop = p_shop and loan = p_loan order by created_at desc, id desc limit 1;
    if (p_kind = 'recovered' and coalesce(latest, '') not in ('lost', 'stolen'))
       or (p_kind in ('lost', 'stolen') and latest in ('lost', 'stolen')) then
      raise exception 'Incident already open or recovery unavailable';
    end if;
    insert into emilock_private.security_incidents(shop, loan, kind, reason, actor)
      values (p_shop, p_loan, p_kind, trim(p_reason), auth.uid());
    perform emilock_private.write_compliance_audit(
      p_shop, p_loan, 'owner', 'security_incident.' || p_kind, latest, p_kind,
      jsonb_build_object('reason', trim(p_reason))
    );
  end if;
  return coalesce((select jsonb_agg(to_jsonb(history) order by created_at desc, id desc) from (
    select id, kind, reason, actor, created_at from emilock_private.security_incidents
    where shop = p_shop and loan = p_loan order by created_at desc, id desc limit 50
  ) history), '[]'::jsonb);
end $$;

create or replace function public.security_incident_index(p_shop uuid, p_kind text, p_sale uuid, p_offset integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.jwt()->>'aal' is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Owner MFA required' using errcode = '42501'; end if;
  if p_kind is not null and p_kind not in ('lost', 'stolen', 'recovered') then
    raise exception 'Invalid incident filter' using errcode = '22023';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc, id desc) from (
    select id, loan, kind, created_at from (
      select distinct on (loan) id, loan, kind, created_at
      from emilock_private.security_incidents
      where shop = p_shop and (p_sale is null or loan = p_sale)
      order by loan, created_at desc, id desc
    ) latest
    where p_kind is null or kind = p_kind
    order by created_at desc, id desc limit 21 offset least(10000, greatest(0, coalesce(p_offset, 0)))
  ) page), '[]'::jsonb);
end $$;

-- 11. Sanitize audit payload in branch_admin
create or replace function public.branch_admin(p_shop uuid, p_action text default 'list', p_data jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  target uuid := (p_data->>'actor')::uuid;
  job_name text := p_data->>'job';
  location_name text := p_data->>'branch';
  allowed text[];
  chosen text[];
  note text := trim(coalesce(p_data->>'reason', ''));
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where actor = auth.uid() and shop = p_shop and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_action <> 'list' then
    if target is null or target = auth.uid() or length(note) not between 5 and 500 then
      raise exception 'Verify staff account and reason';
    end if;
    if p_action = 'assign' then
      allowed := emilock_private.branch_permissions(job_name);
      chosen := array(select distinct jsonb_array_elements_text(p_data->'permissions'));
      if allowed is null or not (chosen <@ allowed) or not (chosen && array['inventory', 'agreements'])
         or ('collect' = any(chosen) and not 'agreements' = any(chosen))
         or ('register' = any(chosen) and not 'inventory' = any(chosen))
         or ('disputes' = any(chosen) and not 'agreements' = any(chosen))
         or not exists (select 1 from public.shops where id = p_shop and location_name = any(branches))
         or not exists (select 1 from auth.users where id = target and email_confirmed_at is not null)
      then raise exception 'Invalid scope, permissions or unverified staff account' using errcode = '22023'; end if;
      insert into emilock_private.branch_staff(shop, actor, branch, job, permissions)
        values (p_shop, target, location_name, job_name, chosen)
        on conflict (shop, actor) do update set branch = excluded.branch, job = excluded.job, permissions = excluded.permissions;
    elsif p_action in ('suspend', 'resume') then
      update emilock_private.branch_staff set suspended = (p_action = 'suspend') where shop = p_shop and actor = target;
      if not found then raise exception 'Unknown branch staff'; end if;
    elsif p_action = 'remove' then
      delete from emilock_private.branch_staff where shop = p_shop and actor = target;
      if not found then raise exception 'Unknown branch staff'; end if;
    else raise exception 'Unknown action'; end if;
    insert into public.access_signals(actor, shop) values (target, p_shop) on conflict (actor, shop) do update set revision = excluded.revision;
    insert into public.workspace_signals(shop, topic) values (p_shop, 'staff') on conflict (shop, topic) do update set revision = excluded.revision;
    perform emilock_private.write_compliance_audit(
      p_shop, null, 'owner', 'branch.' || p_action, null, null,
      jsonb_build_object('branch', location_name, 'job', job_name, 'target_id_tail', right(target::text, 8))
    );
  end if;
  return jsonb_build_object(
    'roles', (select jsonb_object_agg(role_name, emilock_private.branch_permissions(role_name))
      from unnest(array['administrator', 'branch_manager', 'salesperson', 'collection_agent', 'accountant', 'compliance_reviewer', 'auditor']) role_name),
    'people', coalesce((select jsonb_agg(to_jsonb(b) || jsonb_build_object('email', u.email) order by b.branch, u.email)
      from emilock_private.branch_staff b join auth.users u on u.id = b.actor where b.shop = p_shop), '[]')
  );
end $$;

-- 12. Revoke unintended execute grants on private helper/trigger functions
revoke execute on function
  emilock_private.retire_control_delivery(),
  emilock_private.reject_released_enrollment(),
  emilock_private.cancel_unsettled_release(),
  emilock_private.record_till_entry(),
  emilock_private.guard_active_record(),
  emilock_private.push_event(),
  emilock_private.prevent_retired_assignment(),
  emilock_private.guard_staff_scope()
from public, anon, authenticated;

-- 13. Add 7 missing performance indexes for filtering & pagination
create index if not exists device_control_commands_shop_status_action_idx
  on public.device_control_commands (shop, status, action);
create index if not exists device_heartbeats_shop_device_time_idx
  on public.device_heartbeats (shop, device, recorded_at desc);
create index if not exists device_compatibility_registry_shop_lower_model_idx
  on public.device_compatibility_registry (shop, lower(model));
create index if not exists agreements_shop_voided_idx
  on public.agreements (shop, voided_at);
create index if not exists agreements_shop_enrollment_status_idx
  on public.agreements (shop, enrollment_status);
create index if not exists device_control_notices_lookup_idx
  on public.device_control_notices (shop, loan, notice_type, sent_at);
create index if not exists customers_shop_archived_idx
  on public.customers (shop, archived_at);
create index if not exists devices_shop_archived_sold_idx
  on public.devices (shop, archived_at, sold);
create index if not exists security_incidents_shop_kind_time_idx
  on emilock_private.security_incidents (shop, kind, created_at desc);
