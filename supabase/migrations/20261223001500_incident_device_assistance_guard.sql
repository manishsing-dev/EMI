-- Keep customer assistance limited to supported recovery until consent and
-- commercial provider onboarding are available. Existing release and restoration
-- workflows retain their separate authorization and acknowledgement checks.
create function emilock_private.guard_assistance_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.action in ('ring_phone', 'locate_device', 'request_partial_restriction', 'request_full_restriction') then
    raise exception 'This device operation is currently unavailable' using errcode='0A000';
  end if;
  if new.action = 'stop_ring' and not exists (
    select 1
    from emilock_private.device_enrollment_tokens t
    join public.device_heartbeats h on (h.shop,h.loan)=(t.shop,t.loan)
    join public.agreements a on (a.shop,a.id)=(t.shop,t.loan)
    where t.shop=new.shop and t.loan=new.loan and t.expires_at>now()
      and a.voided_at is null and h.recorded_at >= now()-interval '30 minutes'
      and not exists (select 1 from emilock_private.release_receipts r where r.loan=t.loan)
  ) then
    raise exception 'Device has no recent verified enrollment check-in' using errcode='22023';
  end if;
  return new;
end $$;

revoke all on function emilock_private.guard_assistance_request() from public,anon,authenticated;
create trigger guard_assistance_request before insert on public.device_control_commands
for each row execute function emilock_private.guard_assistance_request();

-- Prevent previously installed clients from storing background location fixes.
create function emilock_private.reject_background_location() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'Background location sharing is disabled' using errcode='42501';
end $$;

revoke all on function emilock_private.reject_background_location() from public,anon,authenticated;
create trigger reject_background_location before insert on public.device_locations
for each row execute function emilock_private.reject_background_location();
