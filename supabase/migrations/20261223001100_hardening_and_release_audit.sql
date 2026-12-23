-- Migration: Enrollment verification integrity & release state guard
-- Ensures manual UI enrollment status updates can never falsely claim technical verification ('verified')
-- or revert a confirmed released device without real device telemetry evidence.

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

  select a.enrollment_status
    into prev_status
  from public.agreements a
  where a.shop = p_shop and a.id = p_loan;

  if not found then
    raise exception 'Agreement unavailable' using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.device_control_heartbeats h
    where h.shop = p_shop
      and h.loan = p_loan
      and h.applied_state = 'RELEASED_COMPLETED'
  ) into is_released;

  if is_released and p_status <> prev_status then
    raise exception 'Cannot alter enrollment status after confirmed device release' using errcode = '22023';
  end if;

  if p_status = 'verified' then
    select exists (
      select 1
      from public.device_control_heartbeats h
      where h.shop = p_shop
        and h.loan = p_loan
    ) into has_device_verification;

    if not has_device_verification then
      raise exception 'Verified status requires confirmed device check-in telemetry' using errcode = '22023';
    end if;
  end if;

  update public.agreements
  set enrollment_status = p_status,
      enrollment_note = clean_note
  where shop = p_shop and id = p_loan;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'enrollment.status_updated', prev_status, p_status,
    jsonb_build_object('note', clean_note, 'manual_update', true)
  );
end $$;

revoke execute on function
  emilock_private.update_agreement_enrollment_status(uuid, uuid, text, text),
  public.update_agreement_enrollment_status(uuid, uuid, text, text)
from public, anon, authenticated;

grant execute on function
  emilock_private.update_agreement_enrollment_status(uuid, uuid, text, text),
  public.update_agreement_enrollment_status(uuid, uuid, text, text)
to authenticated;
