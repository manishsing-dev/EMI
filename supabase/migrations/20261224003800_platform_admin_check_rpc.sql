-- Lightweight RPC so the Admin Web knows explicitly whether the signed-in user
-- is in emilock_private.platform_admins without firing Super Admin RPCs.
create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from emilock_private.platform_admins p
    where p.actor = auth.uid()
  );
$$;

revoke all on function public.is_platform_admin() from public, anon;
grant execute on function public.is_platform_admin() to authenticated;
