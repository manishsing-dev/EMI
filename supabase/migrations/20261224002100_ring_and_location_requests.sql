-- Enable customer-visible remote ring (auto-stop 30s) and foreground location-consent
-- request notifications when the device has an active non-revoked credential and recent check-in.
-- Background stealth location inserts remain strictly blocked by reject_background_location().
-- Unlock, stop_ring, and permanent release are never blocked by restriction flags.

create or replace function emilock_private.guard_assistance_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.action in ('ring_phone', 'stop_ring', 'locate_device') and not exists (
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
