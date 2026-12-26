-- Expose voided/used agreement history in check_device_identifiers so staff
-- never mistake a previously voided device for a brand-new unit during New Sale.

create or replace function emilock_private.check_device_identifiers(
  p_shop uuid,
  p_serial text,
  p_imei1 text default null,
  p_imei2 text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_serial text := nullif(upper(trim(coalesce(p_serial, ''))), '');
  v_imei1 text := nullif(trim(coalesce(p_imei1, '')), '');
  v_imei2 text := nullif(trim(coalesce(p_imei2, '')), '');
  existing public.devices%rowtype;
  has_active_sale boolean;
  v_void_count integer := 0;
  v_last_void_reason text;
  v_last_voided_at timestamptz;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier', 'clerk')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select * into existing
  from public.devices d
  where d.shop = p_shop and (
    (v_serial is not null and upper(d.serial) = v_serial)
    or (v_imei1 is not null and (d.imei1 = v_imei1 or d.imei2 = v_imei1))
    or (v_imei2 is not null and (d.imei1 = v_imei2 or d.imei2 = v_imei2))
  )
  order by d.sold desc, d.created_at desc
  limit 1;

  if not found then
    return jsonb_build_object('match', 'none');
  end if;

  select (
    exists (
      select 1 from public.agreements a
      where a.shop = p_shop and a.device = existing.id
        and a.voided_at is null and a.return_closed_at is null
    )
    or exists (
      select 1 from public.sale_items si
      where si.shop = p_shop and si.device_id = existing.id and si.status = 'sold'
    )
  ) into has_active_sale;

  select count(*)::integer into v_void_count
  from public.agreements a
  where a.shop = p_shop and a.device = existing.id and a.voided_at is not null;

  if v_void_count > 0 then
    select a.void_reason, a.voided_at
    into v_last_void_reason, v_last_voided_at
    from public.agreements a
    where a.shop = p_shop and a.device = existing.id and a.voided_at is not null
    order by a.voided_at desc
    limit 1;
  end if;

  if existing.sold or has_active_sale then
    return jsonb_build_object(
      'match', 'duplicate_sold',
      'device_id', existing.id,
      'model', existing.model,
      'serial_tail', existing.serial_tail,
      'imei1_tail', existing.imei1_tail,
      'branch', existing.branch,
      'previously_voided', (v_void_count > 0),
      'prior_void_count', v_void_count,
      'last_void_reason', v_last_void_reason,
      'last_voided_at', v_last_voided_at
    );
  end if;

  return jsonb_build_object(
    'match', 'available_inventory',
    'device_id', existing.id,
    'brand', existing.brand,
    'model', existing.model,
    'serial_tail', existing.serial_tail,
    'imei1_tail', existing.imei1_tail,
    'imei2_tail', existing.imei2_tail,
    'branch', existing.branch,
    'condition', existing.condition,
    'lifecycle_status', existing.lifecycle_status,
    'previously_voided', (v_void_count > 0),
    'prior_void_count', v_void_count,
    'last_void_reason', v_last_void_reason,
    'last_voided_at', v_last_voided_at
  );
end $$;
