-- Migration #17: Shop support/address contact info (zero background GPS!)
-- Adds shop_address, shop_phone, and shop_maps_url (validated HTTPS) to public.shops,
-- exposes them in borrower_status_by_token(), and adds owner-only update_shop_support RPC.

alter table public.shops
  add column if not exists shop_address text not null default '',
  add column if not exists shop_phone text not null default '',
  add column if not exists shop_maps_url text not null default '';

alter table public.shops drop constraint if exists shops_shop_maps_url_chk;
alter table public.shops add constraint shops_shop_maps_url_chk
  check (shop_maps_url = '' or shop_maps_url ~ '^https://[A-Za-z0-9.-]+(/.*)?$');

create or replace function emilock_private.update_shop_support(
  p_shop uuid,
  p_shop_address text,
  p_shop_phone text,
  p_shop_maps_url text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_addr text := trim(coalesce(p_shop_address, ''));
  v_phone text := trim(coalesce(p_shop_phone, ''));
  v_maps text := trim(coalesce(p_shop_maps_url, ''));
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if length(v_addr) > 400
     or (v_phone <> '' and v_phone !~ '^[0-9+\- ]{8,20}$')
     or (v_maps <> '' and v_maps !~ '^https://[A-Za-z0-9.-]+(/.*)?$') then
    raise exception 'Invalid shop address, phone, or HTTPS Maps link' using errcode = '22023';
  end if;

  update public.shops
  set shop_address = v_addr,
      shop_phone = v_phone,
      shop_maps_url = v_maps
  where id = p_shop;

  perform emilock_private.write_compliance_audit(
    p_shop, null, 'owner', 'shop.support_updated', null, null,
    jsonb_build_object('has_address', v_addr <> '', 'has_maps_url', v_maps <> '')
  );
end $$;

create or replace function public.update_shop_support(
  p_shop uuid,
  p_shop_address text,
  p_shop_phone text,
  p_shop_maps_url text
)
returns void language sql security invoker set search_path = '' as $$
  select emilock_private.update_shop_support(p_shop, p_shop_address, p_shop_phone, p_shop_maps_url);
$$;

-- Include shop address / phone / Maps link in borrower_status_by_token
create or replace function emilock_private.borrower_status_by_token(
  p_agreement uuid,
  p_enrollment_token text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller record;
  res jsonb;
begin
  select * into caller from emilock_private.verify_device_caller(p_agreement, p_enrollment_token);
  if not found then raise exception 'Forbidden' using errcode = '42501'; end if;

  select jsonb_build_object(
    'agreement_id', a.id,
    'enrollment_reference', a.enrollment_reference,
    'enrollment_status', a.enrollment_status,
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
  join public.shops s on s.id = a.shop
  join public.customers c on c.shop = a.shop and c.id = a.customer
  join public.devices d on d.shop = a.shop and d.id = a.device
  cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
  where a.shop = caller.shop and a.id = p_agreement;

  return res;
end $$;

revoke execute on function
  emilock_private.update_shop_support(uuid, text, text, text),
  public.update_shop_support(uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function
  emilock_private.update_shop_support(uuid, text, text, text),
  public.update_shop_support(uuid, text, text, text)
  to authenticated;
