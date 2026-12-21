-- Serialize posting and retry checks on the same agreement.
create function emilock_private.post_cash(p_shop uuid, p_loan uuid, p_amount bigint, p_ref text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  reference text := upper(trim(p_ref));
  existing public.entries%rowtype;
  posted_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop=p_shop and actor=auth.uid() and role in ('owner','cashier')
  ) then raise exception 'Forbidden' using errcode='42501'; end if;
  if p_amount is null or p_amount<=0 or coalesce(reference,'')='' then
    raise exception 'Invalid payment' using errcode='22023';
  end if;
  perform 1 from public.agreements where shop=p_shop and id=p_loan for update;
  if not found then raise exception 'Unavailable' using errcode='42501'; end if;
  select * into existing from public.entries where shop=p_shop and ref=reference;
  if found then
    if existing.loan=p_loan and existing.amount=p_amount and existing.undo is null then
      return existing.id;
    end if;
    raise exception 'Payment reference already used' using errcode='23505';
  end if;
  insert into public.entries(shop,loan,amount,ref)
  values(p_shop,p_loan,p_amount,reference) returning id into posted_id;
  return posted_id;
end $$;

create function public.post_cash(p_shop uuid, p_loan uuid, p_amount bigint, p_ref text)
returns uuid language sql security invoker set search_path='' as $$
  select emilock_private.post_cash(p_shop,p_loan,p_amount,p_ref)
$$;
revoke execute on function public.post_cash(uuid,uuid,bigint,text),
  emilock_private.post_cash(uuid,uuid,bigint,text) from public,anon;
grant execute on function public.post_cash(uuid,uuid,bigint,text),
  emilock_private.post_cash(uuid,uuid,bigint,text) to authenticated;
