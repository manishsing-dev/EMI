-- EMIGuard Non-Destructive Hardening Migration
-- Fixes:
--   1. Contract voiding no longer orphans enrolled Android devices (keeps token alive & queues release_permanently)
--   2. Independent financial agreement, release, and inventory states
--   3. Configurable inventory_integration_enabled flag on public.shops (never deletes inventory records)
--   4. Separate cancel_agreement & archive_agreement RPCs (non-destructive)
--   5. Protected data management summary & strict eligibility checks
--
-- SAFETY: Additive only. Never drops, truncates, or deletes customer, agreement, payment, or audit rows.

-- 1. Inventory integration feature flag on shops (defaults true for backward compatibility)
alter table public.shops
  add column if not exists inventory_integration_enabled boolean not null default true;

-- 2. Independent agreement lifecycle & release tracking columns (additive, zero data loss)
alter table public.agreements
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancelled_by uuid,
  add column if not exists cancel_reason text,
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid,
  add column if not exists archive_reason text,
  add column if not exists release_status text not null default 'not_requested'
    check (release_status in ('not_requested', 'requested', 'pending', 'processing', 'confirmed', 'failed')),
  add column if not exists release_reference text,
  add column if not exists release_reason text,
  add column if not exists release_requested_at timestamptz,
  add column if not exists release_confirmed_at timestamptz;

-- 3. Toggle inventory integration setting (owner only, AAL2)
create or replace function emilock_private.set_inventory_integration(
  p_shop uuid,
  p_enabled boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_prev boolean;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select inventory_integration_enabled into v_prev from public.shops where id = p_shop for update;
  if not found then raise exception 'Shop not found' using errcode = '22023'; end if;

  update public.shops set inventory_integration_enabled = p_enabled where id = p_shop;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'settings.inventory_integration_changed',
    coalesce(v_prev::text, 'true'), p_enabled::text,
    jsonb_build_object('enabled', p_enabled)
  );
  return p_enabled;
end $$;

create or replace function public.set_inventory_integration(
  p_shop uuid,
  p_enabled boolean
)
returns boolean language sql security invoker set search_path = '' as $$
  select emilock_private.set_inventory_integration(p_shop, p_enabled);
$$;

-- 4. Safe, enrollment-aware void_wrong_sale (preserves token until device confirms release!)
-- Also respects shops.inventory_integration_enabled so disabled inventory is never modified.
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

  -- Check whether a device was actually enrolled (not merely an unused pending_scan token)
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

  -- Cancel ONLY non-release pending commands (never drop a needed RELEASE_DEVICE!)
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

  -- Revoke unused QR pairing invitations (never allow new enrollments on a voided agreement)
  update emilock_private.enrollment_qr_sessions
  set status = 'revoked',
      revoked_at = now()
  where shop = p_shop and loan = p_loan and status = 'issued';

  if v_has_enrollment and not v_release_confirmed then
    -- CRITICAL FIX: Keep device_enrollment_tokens alive so the phone can authenticate,
    -- pull RELEASE_DEVICE, call clearDeviceOwnerApp(), and ACK release completion!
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
    -- No active enrollment or release already confirmed: safe to expire tokens now.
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

  -- Inventory independence: NEVER touch inventory when integration is disabled!
  if v_inv_enabled then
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
      'inventory_updated', v_inv_enabled,
      'pending_device_release', (v_has_enrollment and not v_release_confirmed),
      'release_reference', v_rel_ref
    )
  );
end $$;

-- 5. Separate non-destructive Cancel agreement RPC
create or replace function emilock_private.cancel_agreement(
  p_shop uuid,
  p_loan uuid,
  p_reason text
)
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

  if v_has_enrollment and not v_release_confirmed then
    if not exists (
      select 1 from public.device_control_commands
      where shop = p_shop and loan = p_loan and action = 'release_permanently' and status = 'pending'
    ) then
      insert into public.device_control_commands(
        shop, loan, device, action, status, reason, actor
      ) values (
        p_shop, p_loan, v_agr.device, 'release_permanently', 'pending',
        'Agreement cancelled — release device: ' || v_reason, auth.uid()
      );
    end if;
  end if;

  update public.agreements
  set cancelled_at = now(),
      cancelled_by = auth.uid(),
      cancel_reason = v_reason,
      release_status = case
        when v_release_confirmed then 'confirmed'
        when v_has_enrollment then 'pending'
        else release_status
      end,
      release_reference = coalesce(release_reference, v_rel_ref),
      release_requested_at = case
        when v_has_enrollment and not v_release_confirmed then coalesce(release_requested_at, now())
        else release_requested_at
      end
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'agreement.cancelled',
    'active', 'cancelled',
    jsonb_build_object('reason', v_reason, 'pending_device_release', (v_has_enrollment and not v_release_confirmed))
  );

  return jsonb_build_object(
    'ok', true,
    'agreement_id', p_loan,
    'release_status', case when v_release_confirmed then 'confirmed' when v_has_enrollment then 'pending' else 'not_requested' end,
    'release_reference', v_rel_ref
  );
end $$;

create or replace function public.cancel_agreement(
  p_shop uuid,
  p_loan uuid,
  p_reason text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.cancel_agreement(p_shop, p_loan, p_reason);
$$;

-- 6. Separate non-destructive Archive / Restore agreement RPC
create or replace function emilock_private.archive_agreement(
  p_shop uuid,
  p_loan uuid,
  p_archive boolean,
  p_reason text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_reason text := trim(coalesce(p_reason, ''));
  v_agr public.agreements%rowtype;
  v_open_cases int;
  v_paid bigint;
  v_total bigint;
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

create or replace function public.archive_agreement(
  p_shop uuid,
  p_loan uuid,
  p_archive boolean,
  p_reason text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.archive_agreement(p_shop, p_loan, p_archive, p_reason);
$$;

-- 7. Data Management summary (read-only counts for owner admin console)
create or replace function emilock_private.data_management_summary(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (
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
    )
  );
end $$;

create or replace function public.data_management_summary(p_shop uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.data_management_summary(p_shop);
$$;

revoke execute on function
  emilock_private.set_inventory_integration(uuid, boolean),
  public.set_inventory_integration(uuid, boolean),
  emilock_private.cancel_agreement(uuid, uuid, text),
  public.cancel_agreement(uuid, uuid, text),
  emilock_private.archive_agreement(uuid, uuid, boolean, text),
  public.archive_agreement(uuid, uuid, boolean, text),
  emilock_private.data_management_summary(uuid),
  public.data_management_summary(uuid)
from public, anon, authenticated;

grant execute on function
  emilock_private.set_inventory_integration(uuid, boolean),
  public.set_inventory_integration(uuid, boolean),
  emilock_private.cancel_agreement(uuid, uuid, text),
  public.cancel_agreement(uuid, uuid, text),
  emilock_private.archive_agreement(uuid, uuid, boolean, text),
  public.archive_agreement(uuid, uuid, boolean, text),
  emilock_private.data_management_summary(uuid),
  public.data_management_summary(uuid)
to authenticated;
