-- Use the agreement row as the common lock for cash posting and hold changes.
-- Case writes already have owner-only RLS. Repeat the check before locking.
create function emilock_private.lock_disputed_agreement() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop=new.shop and actor=auth.uid() and role='owner'
  ) then raise exception 'Forbidden' using errcode='42501'; end if;
  perform 1 from public.agreements where shop=new.shop and id=new.loan for update;
  if not found then raise exception 'Unavailable' using errcode='42501'; end if;
  return new;
end $$;

create function emilock_private.enforce_collection_hold() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  -- check_entry runs first and holds the agreement lock.
  if new.undo is null and exists (
    select 1 from public.cases where shop=new.shop and loan=new.loan and resolution is null
  ) then raise exception 'Collection is paused while a dispute is open' using errcode='EM001'; end if;
  return new;
end $$;
revoke execute on function emilock_private.lock_disputed_agreement(),
  emilock_private.enforce_collection_hold() from public,anon,authenticated;
create trigger lock_disputed_agreement before insert or update of resolution on public.cases
for each row execute function emilock_private.lock_disputed_agreement();
create trigger zz_enforce_collection_hold before insert on public.entries
for each row execute function emilock_private.enforce_collection_hold();
