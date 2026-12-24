-- Migration: Separate short-lived single-use QR pairing invitations from renewable
-- enrolled-device credentials and keep customer-account authentication independent.
-- Non-destructive and additive: preserves all existing agreements, payments, receipts,
-- release_receipts, RLS policies, consent checks, and verify_device_caller boundaries.

-- 1. Extend device_enrollment_tokens with credential lifecycle metadata & separate pairing slot
alter table emilock_private.device_enrollment_tokens
  add column if not exists credential_kind text not null default 'pairing_qr'
    check (credential_kind in ('pairing_qr', 'enrolled_device')),
  add column if not exists paired_at timestamptz,
  add column if not exists revoked_at timestamptz,
  add column if not exists last_rotated_at timestamptz,
  add column if not exists pairing_token_sha256 text unique
    check (pairing_token_sha256 is null or pairing_token_sha256 ~ '^[a-f0-9]{64}$'),
  add column if not exists pairing_expires_at timestamptz,
  add column if not exists pairing_consumed_at timestamptz;

comment on column emilock_private.device_enrollment_tokens.token_sha256 is
  'SHA-256 hash of the active device credential (or legacy un-exchanged pairing QR before first exchange).';
comment on column emilock_private.device_enrollment_tokens.pairing_token_sha256 is
  'SHA-256 hash of an unused single-use 7-day pairing QR invitation; regenerating this never invalidates an active enrolled_device credential.';

-- 2. Strict credential assertion helper with non-enumerating diagnostics.
-- Reveals granular reason (released / revoked / expired) ONLY when the caller
-- already proves possession of the matching token_sha256 for p_agreement.
create or replace function emilock_private.assert_device_caller(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns table(shop uuid, device uuid)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_clean text := nullif(trim(coalesce(p_enrollment_token, '')), '');
  v_hash text;
  v_row record;
begin
  if v_clean is null then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  v_hash := encode(pg_catalog.sha256(convert_to(v_clean, 'UTF8')), 'hex');

  select t.shop, t.device, t.expires_at, t.revoked_at, t.credential_kind
  into v_row
  from emilock_private.device_enrollment_tokens t
  join public.agreements a on (a.id, a.shop, a.device) = (t.loan, t.shop, t.device)
  where t.loan = p_agreement
    and t.token_sha256 = v_hash;

  if not found then
    -- Check if caller accidentally presented a pairing-only or consumed invitation hash
    if exists (
      select 1 from emilock_private.device_enrollment_tokens t
      where t.loan = p_agreement and t.pairing_token_sha256 = v_hash
    ) then
      if exists (
        select 1 from emilock_private.device_enrollment_tokens t
        where t.loan = p_agreement and t.pairing_token_sha256 = v_hash and t.pairing_expires_at <= now()
      ) then
        raise exception 'Pairing invitation expired' using errcode = '42501';
      end if;
      raise exception 'Pairing invitation must be exchanged before sync' using errcode = '42501';
    end if;
    -- Generic error prevents cross-agreement/cross-shop enumeration
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if exists (select 1 from emilock_private.release_receipts r where r.loan = p_agreement) then
    raise exception 'Management already released' using errcode = '42501';
  end if;

  if v_row.revoked_at is not null then
    raise exception 'Device credential revoked' using errcode = '42501';
  end if;

  if v_row.expires_at <= now() then
    raise exception 'Device credential expired' using errcode = '42501';
  end if;

  return query select v_row.shop, v_row.device;
end $$;

revoke all on function emilock_private.assert_device_caller(uuid, text) from public, anon, authenticated;

-- 3. Keep verify_device_caller strict: never accepts customer JWTs, revoked, released, or expired tokens
create or replace function emilock_private.verify_device_caller(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns table(shop uuid, device uuid)
language sql stable security definer set search_path = '' as $$
  select t.shop, t.device
  from emilock_private.device_enrollment_tokens t
  join public.agreements a on (a.id, a.shop, a.device) = (t.loan, t.shop, t.device)
  where t.loan = p_agreement
    and t.revoked_at is null
    and t.expires_at > now()
    and not exists (select 1 from emilock_private.release_receipts r where r.loan = t.loan)
    and t.token_sha256 = encode(pg_catalog.sha256(convert_to(trim(p_enrollment_token), 'UTF8')), 'hex');
$$;

-- 4. Update issue_device_enrollment_token so regenerating an unused QR invitation
-- never overwrites an active enrolled_device credential.
create or replace function emilock_private.issue_device_enrollment_token(p_shop uuid, p_loan uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_device uuid;
  v_raw text;
  v_hash text;
  v_exp timestamptz := now() + interval '7 days';
  v_existing emilock_private.device_enrollment_tokens%rowtype;
  v_has_active_enrolled boolean := false;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select device into v_device
  from public.agreements
  where shop = p_shop and id = p_loan and voided_at is null and return_closed_at is null;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  if exists (select 1 from emilock_private.release_receipts where loan = p_loan) then
    raise exception 'Management already released' using errcode = '22023';
  end if;

  v_raw := encode(pg_catalog.sha256(convert_to(gen_random_uuid()::text || ':' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8')), 'hex');
  v_hash := encode(pg_catalog.sha256(convert_to(v_raw, 'UTF8')), 'hex');

  select * into v_existing
  from emilock_private.device_enrollment_tokens
  where loan = p_loan
  for update;

  v_has_active_enrolled := found
    and v_existing.credential_kind = 'enrolled_device'
    and v_existing.revoked_at is null
    and v_existing.expires_at > now();

  if v_has_active_enrolled then
    -- Preserve active enrolled_device credential; rotate only the unused pairing invitation slot.
    update emilock_private.device_enrollment_tokens
    set pairing_token_sha256 = v_hash,
        pairing_expires_at = v_exp,
        pairing_consumed_at = null,
        created_by = auth.uid()
    where loan = p_loan;
  else
    -- No active enrolled credential yet (or prior credential expired/revoked):
    -- issue a fresh 7-day single-use pairing QR (also sets legacy token_sha256 for compatibility).
    insert into emilock_private.device_enrollment_tokens(
      shop, loan, device, token_sha256, expires_at,
      credential_kind, paired_at, revoked_at,
      pairing_token_sha256, pairing_expires_at, pairing_consumed_at,
      created_by, created_at
    )
    values (
      p_shop, p_loan, v_device, v_hash, v_exp,
      'pairing_qr', null, null,
      v_hash, v_exp, null,
      auth.uid(), now()
    )
    on conflict (loan) do update set
      token_sha256 = excluded.token_sha256,
      expires_at = excluded.expires_at,
      credential_kind = 'pairing_qr',
      paired_at = null,
      revoked_at = null,
      pairing_token_sha256 = excluded.pairing_token_sha256,
      pairing_expires_at = excluded.pairing_expires_at,
      pairing_consumed_at = null,
      created_by = auth.uid(),
      created_at = now();
  end if;

  update public.agreements
  set enrollment_token_issued_at = now(),
      enrollment_token_expires_at = case when v_has_active_enrolled then v_existing.expires_at else v_exp end,
      enrollment_reference = coalesce(enrollment_reference, 'ENROLL-' || upper(left(id::text, 8))),
      enrollment_status = case when enrollment_status = 'pending_scan' then 'qr_generated' else enrollment_status end
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner',
    case when v_has_active_enrolled then 'enrollment.pairing_qr_regenerated' else 'enrollment.token_issued' end,
    null, null,
    jsonb_build_object('expires_at', v_exp, 'preserved_enrolled_credential', v_has_active_enrolled)
  );
  return v_raw;
end $$;

-- 5. Single-use pairing QR exchange -> long-lived (90-day) renewable enrolled_device credential
create or replace function emilock_private.exchange_enrollment_token(
  p_agreement uuid,
  p_pairing_token text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_clean text := nullif(trim(coalesce(p_pairing_token, '')), '');
  v_in_hash text;
  v_row emilock_private.device_enrollment_tokens%rowtype;
  v_new_raw text;
  v_new_hash text;
  v_new_exp timestamptz := now() + interval '90 days';
  v_matches_pairing boolean := false;
  v_matches_legacy_qr boolean := false;
begin
  if v_clean is null then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  v_in_hash := encode(pg_catalog.sha256(convert_to(v_clean, 'UTF8')), 'hex');

  select * into v_row
  from emilock_private.device_enrollment_tokens t
  where t.loan = p_agreement
    and (t.pairing_token_sha256 = v_in_hash or t.token_sha256 = v_in_hash)
  for update;

  if not found then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  if exists (select 1 from emilock_private.release_receipts where loan = p_agreement) then
    raise exception 'Management already released' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.agreements a
    where a.id = p_agreement and a.shop = v_row.shop and (a.voided_at is not null or a.return_closed_at is not null)
  ) then
    raise exception 'Agreement unavailable' using errcode = '42501';
  end if;

  v_matches_pairing := coalesce(v_row.pairing_token_sha256 = v_in_hash, false);
  v_matches_legacy_qr := coalesce(v_row.credential_kind = 'pairing_qr' and v_row.token_sha256 = v_in_hash, false);

  if not v_matches_pairing and not v_matches_legacy_qr then
    -- Already-exchanged enrolled_device credential cannot be replayed through pairing exchange
    raise exception 'Invalid pairing invitation' using errcode = '42501';
  end if;

  if v_row.revoked_at is not null and not v_matches_pairing then
    raise exception 'Device credential revoked' using errcode = '42501';
  end if;

  if v_matches_pairing and v_row.pairing_consumed_at is not null then
    raise exception 'Pairing invitation already used' using errcode = '42501';
  end if;

  if v_matches_pairing then
    if coalesce(v_row.pairing_expires_at, v_row.expires_at) <= now() then
      raise exception 'Pairing invitation expired' using errcode = '42501';
    end if;
  else
    if v_row.expires_at <= now() then
      raise exception 'Pairing invitation expired' using errcode = '42501';
    end if;
  end if;

  v_new_raw := encode(pg_catalog.sha256(convert_to(
    gen_random_uuid()::text || ':dev:' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8'
  )), 'hex');
  v_new_hash := encode(pg_catalog.sha256(convert_to(v_new_raw, 'UTF8')), 'hex');

  update emilock_private.device_enrollment_tokens
  set token_sha256 = v_new_hash,
      expires_at = v_new_exp,
      credential_kind = 'enrolled_device',
      paired_at = coalesce(paired_at, now()),
      last_rotated_at = now(),
      revoked_at = null,
      pairing_token_sha256 = null,
      pairing_expires_at = null,
      pairing_consumed_at = now()
  where loan = p_agreement;

  update public.agreements
  set enrollment_token_expires_at = v_new_exp,
      enrollment_status = case when enrollment_status in ('pending_scan', 'qr_generated') then 'device_enrolled' else enrollment_status end
  where shop = v_row.shop and id = p_agreement;

  perform emilock_private.write_compliance_audit(
    v_row.shop, p_agreement, 'device', 'enrollment.credential_exchanged',
    v_row.credential_kind, 'enrolled_device',
    jsonb_build_object('expires_at', v_new_exp)
  );

  return jsonb_build_object(
    'agreement_id', p_agreement,
    'device_credential', v_new_raw,
    'credential_kind', 'enrolled_device',
    'expires_at', v_new_exp
  );
end $$;

create or replace function public.exchange_enrollment_token(
  p_agreement uuid,
  p_pairing_token text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.exchange_enrollment_token(p_agreement, p_pairing_token);
$$;

-- 6. Proactive device credential renewal (ONLY accepts a currently valid enrolled_device credential)
create or replace function emilock_private.renew_device_credential(
  p_agreement uuid,
  p_enrollment_token text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  v_row emilock_private.device_enrollment_tokens%rowtype;
  v_new_raw text;
  v_new_hash text;
  v_new_exp timestamptz := now() + interval '90 days';
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  select * into v_row
  from emilock_private.device_enrollment_tokens
  where loan = p_agreement and shop = caller.shop and device = caller.device
  for update;

  if not found or v_row.credential_kind <> 'enrolled_device' then
    raise exception 'Exchange pairing invitation before renewing' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.agreements a
    where a.id = p_agreement and a.shop = caller.shop and (a.voided_at is not null or a.return_closed_at is not null)
  ) then
    raise exception 'Agreement unavailable' using errcode = '42501';
  end if;

  v_new_raw := encode(pg_catalog.sha256(convert_to(
    gen_random_uuid()::text || ':ren:' || gen_random_uuid()::text || ':' || clock_timestamp()::text, 'UTF8'
  )), 'hex');
  v_new_hash := encode(pg_catalog.sha256(convert_to(v_new_raw, 'UTF8')), 'hex');

  update emilock_private.device_enrollment_tokens
  set token_sha256 = v_new_hash,
      expires_at = v_new_exp,
      last_rotated_at = now()
  where loan = p_agreement;

  update public.agreements
  set enrollment_token_expires_at = v_new_exp
  where shop = caller.shop and id = p_agreement;

  perform emilock_private.write_compliance_audit(
    caller.shop, p_agreement, 'device', 'enrollment.credential_renewed',
    'enrolled_device', 'enrolled_device',
    jsonb_build_object('expires_at', v_new_exp)
  );

  return jsonb_build_object(
    'agreement_id', p_agreement,
    'device_credential', v_new_raw,
    'credential_kind', 'enrolled_device',
    'expires_at', v_new_exp
  );
end $$;

create or replace function public.renew_device_credential(
  p_agreement uuid,
  p_enrollment_token text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.renew_device_credential(p_agreement, p_enrollment_token);
$$;

-- 7. Deliberate owner-only credential revocation (distinct from regenerating an unused QR)
create or replace function emilock_private.revoke_device_enrollment_token(
  p_shop uuid,
  p_loan uuid,
  p_reason text default 'Owner revoked device credential'
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if not exists (select 1 from public.agreements where shop = p_shop and id = p_loan) then
    raise exception 'Agreement unavailable' using errcode = '42501';
  end if;

  update emilock_private.device_enrollment_tokens
  set revoked_at = now(),
      expires_at = now(),
      pairing_token_sha256 = null,
      pairing_expires_at = null
  where shop = p_shop and loan = p_loan;

  delete from emilock_private.push_tokens where loan = p_loan;
  update emilock_private.push_jobs
  set state = 'expired', error_code = 'CREDENTIAL_REVOKED'
  where loan = p_loan and state in ('waiting', 'sending');

  update public.agreements
  set enrollment_token_expires_at = now()
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'enrollment.credential_revoked', null, 'revoked',
    jsonb_build_object('reason', coalesce(v_reason, 'Owner revoked device credential'))
  );
end $$;

create or replace function public.revoke_device_enrollment_token(
  p_shop uuid,
  p_loan uuid,
  p_reason text default 'Owner revoked device credential'
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.revoke_device_enrollment_token(p_shop, p_loan, p_reason);
$$;

-- 8. Wire assert_device_caller diagnostics & non-secret credential metadata into device RPCs
create or replace function emilock_private.borrower_status_by_token(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller record;
  res jsonb;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

  select jsonb_build_object(
    'agreement_id', a.id,
    'enrollment_reference', a.enrollment_reference,
    'enrollment_status', a.enrollment_status,
    'credential_kind', t.credential_kind,
    'credential_expires_at', t.expires_at,
    'shop_name', s.name,
    'shop_address', s.shop_address,
    'shop_phone', s.shop_phone,
    'shop_maps_url', s.shop_maps_url,
    'upi_vpa', s.upi_vpa,
    'gro_name', s.gro_name,
    'gro_email', s.gro_email,
    'gro_phone', s.gro_phone,
    'customer_name', c.name,
    'device_brand', d.brand,
    'device_model', d.model,
    'serial_tail', d.serial_tail,
    'price', a.price,
    'deposit', a.deposit,
    'fee', a.fee,
    'method', a.method,
    'bps', a.bps,
    'as_of', (now() at time zone 'Asia/Kolkata')::date,
    'balance', snap.balance,
    'dpd', snap.dpd,
    'on_hold', snap.on_hold,
    'policy_tier', snap.active_tier,
    'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
    'schedule', coalesce((
      select jsonb_agg(jsonb_build_object('seq', i.seq, 'day', i.due, 'amount', i.amount) order by i.seq)
      from public.installments i where i.shop = a.shop and i.loan = a.id
    ), '[]'),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
        'reference', e.ref,
        'amount', e.amount,
        'day', (e.posted at time zone 'Asia/Kolkata')::date,
        'mode', e.payment_mode
      ) order by e.posted desc)
      from public.entries e where e.shop = a.shop and e.loan = a.id
    ), '[]')
  ) into res
  from public.agreements a
  join emilock_private.device_enrollment_tokens t on t.shop = a.shop and t.loan = a.id
  join public.shops s on s.id = a.shop
  join public.customers c on c.shop = a.shop and c.id = a.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where a.shop = caller.shop and a.id = p_agreement;

  return res;
end $$;

create or replace function emilock_private.device_send_heartbeat(
  p_agreement uuid,
  p_applied_state text,
  p_app_version text,
  p_battery_pct int default null,
  p_network_type text default 'unknown',
  p_enrollment_token text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  caller record;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);
  if coalesce(length(trim(p_app_version)), 0) not between 1 and 40
     or (p_battery_pct is not null and p_battery_pct not between 0 and 100)
     or p_network_type not in ('wifi', 'cellular', 'offline', 'unknown') then
    raise exception 'Invalid heartbeat' using errcode = '22023';
  end if;

  insert into public.device_heartbeats(shop, loan, device, applied_state, app_version, battery_pct, network_type)
  values (caller.shop, p_agreement, caller.device, trim(p_applied_state), trim(p_app_version), p_battery_pct, p_network_type);
end $$;

create or replace function emilock_private.device_poll_commands(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller record;
  rows_json jsonb;
begin
  select * into caller from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);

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

-- 9. Explicit least-privilege grants
revoke execute on function
  emilock_private.exchange_enrollment_token(uuid, text),
  public.exchange_enrollment_token(uuid, text),
  emilock_private.renew_device_credential(uuid, text),
  public.renew_device_credential(uuid, text),
  emilock_private.revoke_device_enrollment_token(uuid, uuid, text),
  public.revoke_device_enrollment_token(uuid, uuid, text)
from public, anon, authenticated;

grant execute on function
  emilock_private.exchange_enrollment_token(uuid, text),
  public.exchange_enrollment_token(uuid, text),
  emilock_private.renew_device_credential(uuid, text),
  public.renew_device_credential(uuid, text)
to anon, authenticated;

grant execute on function
  emilock_private.revoke_device_enrollment_token(uuid, uuid, text),
  public.revoke_device_enrollment_token(uuid, uuid, text)
to authenticated;
