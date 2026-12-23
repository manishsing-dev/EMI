-- Read-only preflight for the void exception in device_ack_command.
-- Does not issue a command, record execution, or alter financial balances.
create function public.device_void_release_eligible(
  p_agreement uuid, p_command_id uuid, p_enrollment_token text
) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from emilock_private.verify_device_caller(p_agreement, p_enrollment_token) caller
    join public.agreements a on (a.shop,a.device,a.id)=(caller.shop,caller.device,p_agreement)
    join public.device_commands c on (c.shop,c.device,c.loan)=(a.shop,a.device,a.id)
    join public.device_control_commands r on (r.shop,r.device,r.loan)=(a.shop,a.device,a.id)
      and c.idempotency_key='ctrl:'||r.id::text
    where a.voided_at is not null and a.release_status='pending'
      and c.id=p_command_id and c.command_type='RELEASE_DEVICE' and c.status='DELIVERED'
      and r.action='release_permanently' and r.status='pending'
      and not exists(select 1 from emilock_private.release_receipts t where t.loan=a.id)
      and coalesce((select sum(e.amount) from public.entries e where e.shop=a.shop and e.loan=a.id),0)=0
  )
$$;
revoke all on function public.device_void_release_eligible(uuid,uuid,text) from public;
grant execute on function public.device_void_release_eligible(uuid,uuid,text) to anon,authenticated;
