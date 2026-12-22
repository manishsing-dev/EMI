-- One revision per shop-wide IST collection count. Late postings reopen the day.
create table emilock_private.cash_closes (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null references public.shops,
  business_day date not null,
  revision integer not null,
  receipts bigint not null,
  expected bigint not null,
  counted bigint not null check(counted between 0 and 9007199254740991),
  note text not null check(length(note)<=500),
  submitted_by uuid not null,
  submitted_at timestamptz not null default clock_timestamp(),
  approved_by uuid check(approved_by<>submitted_by),
  approved_at timestamptz,
  unique(shop,business_day,revision)
);
revoke all on emilock_private.cash_closes from public, anon, authenticated;
create index entries_shop_posted on public.entries(shop,posted);

create function emilock_private.cash_close(p_shop uuid,p_day date,p_action text,
 p_previous uuid,p_counted bigint,p_note text,p_receipts bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  r emilock_private.cash_closes;
  staff text;
  n bigint;
  net bigint;
  start_time timestamptz;
begin
  select role into staff from public.members where shop=p_shop and actor=auth.uid();
  if (auth.jwt()->>'aal') is distinct from 'aal2' or staff is null
    or staff not in ('owner','cashier') then
    raise exception 'Forbidden' using errcode='42501';
  end if;
  if p_day is null or not isfinite(p_day) or p_day>(now() at time zone 'Asia/Kolkata')::date then
    raise exception 'Choose today or an earlier date';
  end if;
  start_time := p_day::timestamp at time zone 'Asia/Kolkata';
  perform pg_advisory_xact_lock(hashtext(p_shop::text),p_day-date '2000-01-01');
  select * into r from emilock_private.cash_closes where shop=p_shop and business_day=p_day
    order by revision desc limit 1;
  -- Entries are immutable. Counting both receipts and reversals detects even net-zero changes.
  select count(*),coalesce(sum(e.amount),0) into n,net
    from public.entries e left join public.entries original on original.id=e.undo
    where e.shop=p_shop and e.posted>=start_time and e.posted<start_time+interval '24 hours'
      and coalesce(original.payment_mode,e.payment_mode)='cash';
  if p_action<>'read' and (p_previous is distinct from r.id or p_receipts is distinct from n) then
    raise exception 'Cash activity changed. Reload the day.';
  end if;
  if p_action='submit' then
    if r.approved_at is not null and r.receipts=n then raise exception 'Already approved'; end if;
    if p_counted<>net and length(trim(coalesce(p_note,'')))<3 then raise exception 'Explain the variance'; end if;
    insert into emilock_private.cash_closes(shop,business_day,revision,receipts,expected,counted,note,submitted_by)
      values(p_shop,p_day,coalesce(r.revision,0)+1,n,net,p_counted,trim(coalesce(p_note,'')),auth.uid())
      returning * into r;
  elsif p_action='approve' then
    if staff<>'owner' or auth.uid()=r.submitted_by then raise exception 'Independent owner required' using errcode='42501'; end if;
    if r.id is null or r.receipts<>n or r.approved_at is not null then raise exception 'No current pending count'; end if;
    update emilock_private.cash_closes set approved_by=auth.uid(),approved_at=clock_timestamp()
      where id=r.id returning * into r;
  elsif p_action is distinct from 'read' then raise exception 'Unknown action';
  end if;
  return jsonb_build_object('expected',net,'receipts',n,'latest',to_jsonb(r),
    'canApprove',staff='owner' and r.submitted_by<>auth.uid() and r.approved_at is null and r.receipts=n);
end $$;
create function public.cash_close(p_shop uuid,p_day date,p_action text default 'read',
 p_previous uuid default null,p_counted bigint default null,p_note text default '',p_receipts bigint default null)
returns jsonb language sql security invoker set search_path='' as $$
 select emilock_private.cash_close(p_shop,p_day,p_action,p_previous,p_counted,p_note,p_receipts)
$$;
revoke execute on function public.cash_close, emilock_private.cash_close from public,anon;
grant execute on function public.cash_close, emilock_private.cash_close to authenticated;
