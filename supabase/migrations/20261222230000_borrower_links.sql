-- A read-only portal capability never doubles as an Android enrollment credential.
create table emilock_private.borrower_links(
 loan uuid primary key references public.agreements,
 digest text not null unique,
 expires_at timestamptz not null
);
revoke all on emilock_private.borrower_links from public,anon,authenticated;

create function emilock_private.manage_borrower_link(p_shop uuid,p_loan uuid,p_revoke boolean)
returns text language plpgsql security definer set search_path='' as $$
declare raw_code text;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
  select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 perform 1 from public.agreements where id=p_loan and shop=p_shop and voided_at is null for update;
 if not found then raise exception 'Agreement unavailable' using errcode='42501'; end if;
 if p_revoke then
   delete from emilock_private.borrower_links where loan=p_loan;
 else
   raw_code:='view_'||replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
   insert into emilock_private.borrower_links(loan,digest,expires_at)
   values(p_loan,encode(sha256(convert_to(raw_code,'UTF8')),'hex'),now()+interval '24 hours')
   on conflict(loan) do update set digest=excluded.digest,expires_at=excluded.expires_at;
 end if;
 perform emilock_private.write_compliance_audit(p_shop,p_loan,'owner',
    case when p_revoke then 'portal.link_revoked' else 'portal.link_issued' end,null,null,'{}'::jsonb);
 return raw_code;
end $$;
create function public.manage_borrower_link(p_shop uuid,p_loan uuid,p_revoke boolean)
returns text language sql security invoker set search_path='' as $$
 select emilock_private.manage_borrower_link(p_shop,p_loan,p_revoke)
$$;
revoke execute on function public.manage_borrower_link,emilock_private.manage_borrower_link from public,anon;
grant execute on function public.manage_borrower_link,emilock_private.manage_borrower_link to authenticated;

create or replace function emilock_private.read_borrower_link(
  p_agreement uuid,
  p_access_code text default null
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller record;
  res jsonb;
begin
  select a.shop into caller from emilock_private.borrower_links b
  join public.agreements a on a.id=b.loan
  where b.loan=p_agreement and a.voided_at is null and b.expires_at>now()
    and b.digest=encode(sha256(convert_to(trim(p_access_code),'UTF8')),'hex');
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
    'release_receipt', (select jsonb_build_object('reference',r.command_id,'confirmed_at',r.confirmed_at)
      from emilock_private.release_receipts r where r.loan=a.id order by r.confirmed_at desc limit 1),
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
create function public.read_borrower_link(p_agreement uuid,p_access_code text)
returns jsonb language sql stable security invoker set search_path='' as $$
 select emilock_private.read_borrower_link(p_agreement,p_access_code)
$$;
revoke execute on function public.read_borrower_link,emilock_private.read_borrower_link from public;
grant execute on function public.read_borrower_link,emilock_private.read_borrower_link to anon,authenticated;
