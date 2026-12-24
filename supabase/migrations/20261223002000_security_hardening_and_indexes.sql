-- ============================================================================
-- Migration: 20261223002000_security_hardening_and_indexes.sql
-- Purpose:   Additive Supabase security hardening, defense-in-depth RLS,
--            revocation/release enforcement on device RPCs, RLS initplan
--            optimization, safe history FK protection, and covering indexes
--            for 20 unindexed foreign keys.
-- Compatibility:
--   * Strictly non-destructive: deletes NO data, disables NO RLS or triggers,
--     keeps all legitimate customer-account, staff, owner, and device RPC
--     contracts intact alongside 20261223001900_enrollment_credential_lifecycle.sql.
--   * Does NOT drop any existing "unused" indexes (stats reset easily).
--   * Does NOT move or drop pg_net (optional hosted push hook dependency).
--   * Does NOT revoke emilock_private schema USAGE (required by existing
--     public.* SECURITY INVOKER wrappers calling emilock_private.* RPCs).
-- Pre-migration checks:
--   * Verify backup/PITR exists before running on hosted Supabase.
--   * Confirm 20261223001900_enrollment_credential_lifecycle.sql is applied
--     first (defines emilock_private.assert_device_caller and revoked_at).
--   * Run during low-traffic window for CREATE INDEX / FK constraint swaps
--     (use CONCURRENTLY outside a transaction on large live tables if needed).
-- Post-migration verification:
--   * Confirm all 21 emilock_private tables report rowsecurity = true and
--     0 direct grants to PUBLIC/anon/authenticated.
--   * Re-run Supabase security/performance advisors and multi-role smoke tests.
-- Rollback notes (manual, only if needed):
--   * ALTER TABLE emilock_private.<t> DISABLE ROW LEVEL SECURITY; (only if an
--     unexpected direct-role dependency appears — none should exist).
--   * DROP INDEX IF EXISTS <idx_name>; for any index added in Section 6.
--   * Re-apply prior function definitions from 000200/000400/001000/001300 if
--     reverting RPC/policy refinements.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Defense-in-depth RLS & explicit REVOKE on all 12 emilock_private tables
--    that lacked RLS in migrations (11 flagged + security_incidents).
--    Zero permissive policies are intentionally created: all legitimate access
--    flows strictly through owner-owned SECURITY DEFINER RPCs.
-- ----------------------------------------------------------------------------
alter table emilock_private.borrower_links enable row level security;
alter table emilock_private.branch_staff enable row level security;
alter table emilock_private.cash_closes enable row level security;
alter table emilock_private.payment_links enable row level security;
alter table emilock_private.push_jobs enable row level security;
alter table emilock_private.push_tokens enable row level security;
alter table emilock_private.release_receipts enable row level security;
alter table emilock_private.restorations enable row level security;
alter table emilock_private.return_cases enable row level security;
alter table emilock_private.security_incidents enable row level security;
alter table emilock_private.till_events enable row level security;
alter table emilock_private.tills enable row level security;

revoke all on table
  emilock_private.borrower_links,
  emilock_private.branch_staff,
  emilock_private.cash_closes,
  emilock_private.payment_links,
  emilock_private.push_jobs,
  emilock_private.push_tokens,
  emilock_private.release_receipts,
  emilock_private.restorations,
  emilock_private.return_cases,
  emilock_private.security_incidents,
  emilock_private.till_events,
  emilock_private.tills
from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 2. Revoke unnecessary EXECUTE grants on internal emilock_private helpers &
--    trigger functions (all callers are SECURITY DEFINER RPCs or triggers).
-- ----------------------------------------------------------------------------
revoke execute on function
  emilock_private.branch_permissions(text),
  emilock_private.compute_compatibility_status(),
  emilock_private.normalize_indian_mobile(text)
from public, anon, authenticated;

-- Restore EXECUTE on emilock_private.device_ack_command (revoked in 001800 without
-- re-grant, breaking the SECURITY INVOKER wrapper public.device_ack_command).
-- Callers remain strictly authenticated inside the function via verify_device_caller
-- (checks revoked_at is null, expires_at > now(), and release_receipts exclusion)
-- plus the idempotent release_receipts retry path.
grant execute on function
  emilock_private.device_ack_command(uuid, uuid, text, text, text)
to anon, authenticated;

-- Ensure stop_ring check-in guard also rejects revoked credentials introduced in 001900.
-- Keeps ring_phone and locate_device blocked (no expansion of device privileges).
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
    where t.shop = new.shop and t.loan = new.loan
      and t.revoked_at is null and t.expires_at > now()
      and a.voided_at is null and h.recorded_at >= now() - interval '30 minutes'
      and not exists (select 1 from emilock_private.release_receipts r where r.loan = t.loan)
  ) then
    raise exception 'Device has no recent verified enrollment check-in' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function emilock_private.guard_assistance_request() from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 3. Enforce revoked_at & release_receipts checks on device-lifecycle RPCs
--    while keeping the existing access contract and anon-callable boundaries
--    for enrolled Android devices (no customer JWT bypass).
-- ----------------------------------------------------------------------------
create or replace function public.device_push(
  p_agreement uuid,
  p_enrollment_token text,
  p_token text default null,
  p_ack uuid default null
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from emilock_private.assert_device_caller(p_agreement, p_enrollment_token);
  perform 1 from emilock_private.device_enrollment_tokens t
    where t.loan = p_agreement and t.revoked_at is null and t.expires_at > now()
    for share;
  if not found then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_ack is not null then
    update emilock_private.push_jobs
      set state = 'synced', synced_at = coalesce(synced_at, now()), error_code = null
      where id = p_ack and loan = p_agreement and state in ('sending', 'accepted', 'synced');
    if not found then
      raise exception 'Delivery unavailable' using errcode = '22023';
    end if;
  elsif p_token = '' then
    delete from emilock_private.push_tokens where loan = p_agreement;
  elsif p_token is not null and length(p_token) between 20 and 4096 and p_token !~ '[[:space:]]' then
    insert into emilock_private.push_tokens(loan, token) values (p_agreement, p_token)
    on conflict (loan) do update set token = excluded.token, updated_at = clock_timestamp()
      where emilock_private.push_tokens.token <> excluded.token;
  else
    raise exception 'Invalid registration' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.device_push(uuid, text, text, uuid) from public;
grant execute on function public.device_push(uuid, text, text, uuid) to anon, authenticated;

create or replace function public.report_restoration(
  p_loan uuid,
  p_enrollment_token text,
  p_expires bigint
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  t emilock_private.device_enrollment_tokens;
  issue uuid;
begin
  perform 1 from emilock_private.assert_device_caller(p_loan, p_enrollment_token);
  select * into t from emilock_private.device_enrollment_tokens
    where loan = p_loan and revoked_at is null and expires_at > now()
    for share;
  if not found then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update emilock_private.restorations
    set redeemed_at = now()
    where shop = t.shop and loan = t.loan
      and expires = p_expires and issued_at >= t.created_at and redeemed_at is null
    returning id into issue;
  if found then
    perform emilock_private.write_compliance_audit(
      t.shop, p_loan, 'device', 'restore.reported', null, null,
      jsonb_build_object('reference', issue)
    );
  elsif not exists (
    select 1 from emilock_private.restorations
    where loan = p_loan and expires = p_expires and redeemed_at is not null
  ) then
    raise exception 'Unknown issuance' using errcode = '22023';
  end if;
end $$;
revoke execute on function public.report_restoration(uuid, text, bigint) from public;
grant execute on function public.report_restoration(uuid, text, bigint) to anon, authenticated;

create or replace function public.push_console(p_shop uuid, p_request uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_request is not null then
    perform 1 from public.agreements a
      join emilock_private.device_enrollment_tokens t on t.loan = a.id
      join emilock_private.push_tokens pt on pt.loan = a.id
      where a.shop = p_shop and a.id = p_request and a.voided_at is null
        and t.revoked_at is null and t.expires_at > now()
        and not exists (select 1 from emilock_private.release_receipts r where r.loan = a.id)
      for update of a;
    if not found then raise exception 'Active device registration required'; end if;
    if exists (
      select 1 from emilock_private.push_jobs
      where loan = p_request and reason = 'manual' and requested > now() - interval '1 minute'
    ) then raise exception 'Wait one minute before requesting another sync'; end if;
    insert into emilock_private.push_jobs(shop, loan, reason) values (p_shop, p_request, 'manual');
    perform emilock_private.write_compliance_audit(p_shop, p_request, 'owner', 'device.sync_requested', null, null, '{}');
  end if;
  return jsonb_build_object(
    'registered', coalesce((
      select jsonb_agg(t.loan) from emilock_private.push_tokens pt
      join emilock_private.device_enrollment_tokens t on t.loan = pt.loan
      where t.shop = p_shop and t.revoked_at is null and t.expires_at > now()
        and not exists (select 1 from emilock_private.release_receipts r where r.loan = t.loan)
    ), '[]'),
    'deliveries', coalesce((
      select jsonb_agg(to_jsonb(x) order by requested desc) from (
        select id, loan, reason, requested, state, attempts, next_attempt, accepted_at, synced_at, error_code
        from emilock_private.push_jobs where shop = p_shop order by requested desc limit 50
      ) x
    ), '[]')
  );
end $$;
revoke execute on function public.push_console(uuid, uuid) from public, anon;
grant execute on function public.push_console(uuid, uuid) to authenticated;

create or replace function public.claim_push()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j emilock_private.push_jobs;
  pt emilock_private.push_tokens;
begin
  update emilock_private.push_jobs
    set state = 'expired', error_code = 'DELIVERY_TIMEOUT'
    where state in ('waiting', 'sending')
      and (requested < now() - interval '1 hour' or (attempts >= 6 and next_attempt <= now()));
  select q.* into j from emilock_private.push_jobs q
    join emilock_private.push_tokens p on p.loan = q.loan
    join emilock_private.device_enrollment_tokens t on t.loan = q.loan
      and t.revoked_at is null and t.expires_at > now()
      and not exists (select 1 from emilock_private.release_receipts r where r.loan = t.loan)
    where q.state in ('waiting', 'sending') and q.next_attempt <= now()
    order by q.requested limit 1 for update of q skip locked;
  if not found then return null; end if;
  select * into pt from emilock_private.push_tokens where loan = j.loan;
  update emilock_private.push_jobs
    set state = 'sending', attempts = attempts + 1, claim = gen_random_uuid(),
        token_version = pt.updated_at, next_attempt = now() + interval '90 seconds'
    where id = j.id returning * into j;
  return jsonb_build_object('id', j.id, 'claim', j.claim, 'token', pt.token);
end $$;
revoke execute on function public.claim_push() from public, anon, authenticated;

create or replace function public.restoration_console(p_shop uuid, p_loan uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  secret text;
  deadline bigint;
  ticket text;
  issue uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if p_reason is not null then
    if length(trim(p_reason)) not between 5 and 500 then
      raise exception 'Reason must be 5–500 characters';
    end if;
    select token_sha256 into secret from emilock_private.device_enrollment_tokens
      where shop = p_shop and loan = p_loan
        and revoked_at is null
        and expires_at > clock_timestamp() + interval '10 minutes'
        and not exists (select 1 from emilock_private.release_receipts r where r.loan = p_loan)
      for update;
    if not found or not exists (
      select 1 from public.device_heartbeats where shop = p_shop and loan = p_loan
    ) then raise exception 'An active credential and device check-in are required'; end if;
    if exists (
      select 1 from emilock_private.restorations
      where loan = p_loan and issued_at > clock_timestamp() - interval '30 seconds'
    ) then raise exception 'Wait 30 seconds before issuing another code'; end if;
    deadline := floor(extract(epoch from clock_timestamp()))::bigint + 600;
    insert into emilock_private.restorations(shop, loan, issued_by, expires, reason)
      values (p_shop, p_loan, auth.uid(), deadline, trim(p_reason)) returning id into issue;
    ticket := upper(lpad(to_hex(deadline), 8, '0') || left(encode(extensions.hmac(
      convert_to('EMIGUARD-RESTORE-1:' || p_loan::text || ':' || deadline::text, 'UTF8'),
      decode(secret, 'hex'), 'sha256'
    ), 'hex'), 16));
    perform emilock_private.write_compliance_audit(
      p_shop, p_loan, 'owner', 'restore.issued', null, null,
      jsonb_build_object('reference', issue, 'reason', trim(p_reason), 'expires', deadline)
    );
  end if;
  return jsonb_build_object(
    'ticket', ticket,
    'expires', deadline,
    'history', coalesce((
      select jsonb_agg(to_jsonb(x) order by issued_at desc) from (
        select id, issued_at, expires, reason, redeemed_at from emilock_private.restorations
        where shop = p_shop and loan = p_loan order by issued_at desc limit 20
      ) x
    ), '[]')
  );
end $$;
revoke execute on function public.restoration_console(uuid, uuid, text) from public, anon;
grant execute on function public.restoration_console(uuid, uuid, text) to authenticated;

create or replace function public.admin_device_release(p_shop uuid, p_loan uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  access_role text;
  agreement public.agreements%rowtype;
  receipt emilock_private.release_receipts%rowtype;
  delivery public.device_commands%rowtype;
  request_id uuid;
  eligible boolean;
begin
  select role into access_role from public.members where shop = p_shop and actor = auth.uid();
  if (auth.jwt()->>'aal') is distinct from 'aal2' or
     coalesce(access_role, '') not in ('owner', 'cashier') or
     (p_reason is not null and access_role <> 'owner') then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select * into agreement from public.agreements where shop = p_shop and id = p_loan for update;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  select * into receipt from emilock_private.release_receipts
    where loan = p_loan order by confirmed_at desc, command_id limit 1;
  if found then
    return jsonb_build_object('status', 'confirmed', 'eligible', false,
      'reference', receipt.command_id, 'confirmed_at', receipt.confirmed_at);
  end if;

  select * into delivery from public.device_commands
    where shop = p_shop and loan = p_loan and command_type = 'RELEASE_DEVICE'
    order by seq desc limit 1;
  if delivery.status in ('QUEUED', 'DELIVERED') then
    return jsonb_build_object('status', lower(delivery.status), 'eligible', false, 'reference', delivery.id);
  end if;

  select coalesce(
    access_role = 'owner' and agreement.voided_at is null and agreement.cancelled_at is null
    and snap.balance = 0 and not snap.on_hold and exists (
      select 1 from emilock_private.device_enrollment_tokens t
      where t.shop = p_shop and t.loan = p_loan and t.revoked_at is null and t.expires_at > now()
    ), false) into eligible
  from emilock_private.loan_compliance_snapshot(p_shop, p_loan) snap;

  if p_reason is null then
    return jsonb_build_object('status', case when delivery.status = 'FAILED' then 'failed' else 'unconfirmed' end,
      'eligible', coalesce(eligible, false));
  end if;
  if eligible is distinct from true then
    raise exception 'Agreement is ineligible for release' using errcode = '22023';
  end if;

  request_id := emilock_private.issue_device_control_command(p_shop, p_loan, 'release_permanently', p_reason);
  return jsonb_build_object('status', 'requested', 'eligible', false, 'reference', request_id);
end $$;
revoke all on function public.admin_device_release(uuid, uuid, text) from public, anon;
grant execute on function public.admin_device_release(uuid, uuid, text) to authenticated;

-- Re-assert service_role grant on claim_push if role exists in target environment
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.claim_push() to service_role;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 4. Optimize public.device_locations RLS policy (initplan (select auth.uid())
--    + explicit AAL2 check) & replace ON DELETE CASCADE FKs with NO ACTION
--    to prevent accidental loss of location audit history.
-- ----------------------------------------------------------------------------
drop policy if exists device_locations_read_staff on public.device_locations;
create policy device_locations_read_staff
  on public.device_locations for select
  to authenticated
  using (
    ((select (auth.jwt()->>'aal')) = 'aal2')
    and exists (
      select 1 from public.members m
      where m.shop = device_locations.shop
        and m.actor = (select auth.uid())
        and m.role in ('owner', 'cashier')
    )
  );

revoke insert, update, delete, truncate on table public.device_locations from public, anon, authenticated;

alter table public.device_locations
  drop constraint if exists device_locations_shop_fkey,
  drop constraint if exists device_locations_loan_fkey,
  drop constraint if exists device_locations_device_fkey;

alter table public.device_locations
  add constraint device_locations_shop_fkey foreign key (shop) references public.shops(id) on delete no action,
  add constraint device_locations_loan_fkey foreign key (loan) references public.agreements(id) on delete no action,
  add constraint device_locations_device_fkey foreign key (device) references public.devices(id) on delete no action;

-- ----------------------------------------------------------------------------
-- 5. Covering leading-column indexes for all 20 reported unindexed foreign keys
--    High-value runtime / ON DELETE CASCADE indexes first, followed by
--    composite parent-FK validation indexes. Existing unused indexes retained.
-- ----------------------------------------------------------------------------
-- High-value auth lookup & ON DELETE CASCADE indexes
create index if not exists customer_accounts_account_idx
  on emilock_private.customer_accounts (account);
create index if not exists guarantor_accounts_account_idx
  on emilock_private.guarantor_accounts (account);
create index if not exists access_signals_shop_idx
  on public.access_signals (shop);
create index if not exists device_locations_device_idx
  on public.device_locations (device);
create index if not exists device_locations_loan_idx
  on public.device_locations (loan);
create index if not exists push_jobs_shop_loan_idx
  on emilock_private.push_jobs (shop, loan);
create index if not exists return_cases_shop_loan_idx
  on emilock_private.return_cases (shop, loan);
create index if not exists return_cases_shop_replacement_idx
  on emilock_private.return_cases (shop, replacement);

-- Composite parent-FK validation & join indexes
create index if not exists device_enrollment_tokens_shop_device_idx
  on emilock_private.device_enrollment_tokens (shop, device);
create index if not exists device_enrollment_tokens_shop_loan_idx
  on emilock_private.device_enrollment_tokens (shop, loan);
create index if not exists device_enrollments_shop_customer_idx
  on emilock_private.device_enrollments (shop, customer);
create index if not exists device_enrollments_shop_device_idx
  on emilock_private.device_enrollments (shop, device);
create index if not exists enrollment_qr_sessions_shop_customer_idx
  on emilock_private.enrollment_qr_sessions (shop, customer);
create index if not exists enrollment_qr_sessions_shop_device_idx
  on emilock_private.enrollment_qr_sessions (shop, device);
create index if not exists device_commands_shop_device_idx
  on public.device_commands (shop, device);
create index if not exists device_control_commands_shop_device_idx
  on public.device_control_commands (shop, device);
create index if not exists device_handovers_shop_device_idx
  on public.device_handovers (shop, device);
create index if not exists device_handovers_shop_loan_idx
  on public.device_handovers (shop, loan);
create index if not exists device_management_status_shop_device_idx
  on public.device_management_status (shop, device);
create index if not exists device_management_status_shop_loan_idx
  on public.device_management_status (shop, loan);
