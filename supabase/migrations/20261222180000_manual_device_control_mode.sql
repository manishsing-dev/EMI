-- Migration #21: Explicit Manual Device Control Mode & Honest Provider-Confirmed Command Status
-- 1. Adds manual_control_mode (default TRUE) on public.shops so overdue EMIs never auto-trigger locks.
-- 2. Adds honest completion_source ('pending' | 'device_ack' | 'admin_closed_unconfirmed' | 'cancelled')
--    so closing a request in admin UI can NEVER falsely masquerade as physical device confirmation.
-- 3. Preserves mandatory safety guards: dispute holds, restoration after payment, permanent release,
--    owner AAL2 checks, reason validation, tenant isolation, and immutable audit logs.

alter table public.shops
  add column if not exists manual_control_mode boolean not null default true;

grant select(manual_control_mode) on public.shops to authenticated;

alter table public.device_control_commands
  add column if not exists completion_source text not null default 'pending' check (
    completion_source in (
      'pending',
      'device_ack',
      'admin_closed_unconfirmed',
      'provider_confirmed',
      'cancelled',
      'expired',
      'failed'
    )
  ),
  add column if not exists provider_confirmed boolean not null default false;

create or replace function emilock_private.set_shop_manual_control_mode(
  p_shop uuid,
  p_manual_mode boolean
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.shops
  set manual_control_mode = coalesce(p_manual_mode, true)
  where id = p_shop;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'device_control.manual_mode_updated',
    null, case when coalesce(p_manual_mode, true) then 'manual' else 'assisted' end,
    jsonb_build_object('manual_control_mode', coalesce(p_manual_mode, true))
  );
  return coalesce(p_manual_mode, true);
end $$;

create or replace function public.set_shop_manual_control_mode(
  p_shop uuid,
  p_manual_mode boolean
)
returns boolean language sql security invoker set search_path = '' as $$
  select emilock_private.set_shop_manual_control_mode(p_shop, p_manual_mode);
$$;

revoke execute on function
  emilock_private.set_shop_manual_control_mode(uuid, boolean),
  public.set_shop_manual_control_mode(uuid, boolean)
  from public, anon, authenticated;

grant execute on function
  emilock_private.set_shop_manual_control_mode(uuid, boolean),
  public.set_shop_manual_control_mode(uuid, boolean)
  to authenticated;

-- Harden complete_device_control_command: admin manual closure is ALWAYS flagged
-- completion_source = 'admin_closed_unconfirmed' & provider_confirmed = false
-- so UI can NEVER falsely represent physical lock/unlock confirmation.
create or replace function emilock_private.complete_device_control_command(p_shop uuid, p_command uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_loan uuid;
  v_action text;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  update public.device_control_commands
  set status = 'completed',
      completion_source = 'admin_closed_unconfirmed',
      provider_confirmed = false,
      completed_at = now()
  where shop = p_shop and id = p_command and status = 'pending'
  returning loan, action into v_loan, v_action;

  if not found then
    raise exception 'Pending command not found' using errcode = '22023';
  end if;

  perform emilock_private.write_compliance_audit(
    p_shop, v_loan, 'owner', 'device_command.admin_closed_unconfirmed',
    'pending', 'admin_closed_unconfirmed',
    jsonb_build_object('command_id', p_command, 'action', v_action, 'provider_confirmed', false)
  );
end $$;

-- Read-only helper returning shop manual_control_mode (owner/cashier)
create or replace function emilock_private.get_shop_manual_control_mode(p_shop uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_mode boolean;
begin
  if not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select manual_control_mode into v_mode from public.shops where id = p_shop;
  return coalesce(v_mode, true);
end $$;

create or replace function public.get_shop_manual_control_mode(p_shop uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select emilock_private.get_shop_manual_control_mode(p_shop);
$$;

revoke execute on function
  emilock_private.get_shop_manual_control_mode(uuid),
  public.get_shop_manual_control_mode(uuid)
  from public, anon, authenticated;

grant execute on function
  emilock_private.get_shop_manual_control_mode(uuid),
  public.get_shop_manual_control_mode(uuid)
  to authenticated;
