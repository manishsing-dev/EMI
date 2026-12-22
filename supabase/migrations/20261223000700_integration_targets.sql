-- Non-secret identifiers only. Credential material lives in Edge secrets.
create table emilock_private.integration_targets (
  shop uuid primary key references public.shops(id),
  firebase text not null check(firebase='' or firebase ~ '^[a-z][a-z0-9-]{4,28}[a-z0-9]$'),
  merchant text not null check(merchant='' or merchant ~ '^acc_[A-Za-z0-9]{5,40}$')
);
alter table emilock_private.integration_targets enable row level security;
revoke all on emilock_private.integration_targets from public, anon, authenticated;

create function public.integration_targets(p_shop uuid,p_firebase text default null,p_merchant text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
   select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_firebase is not null or p_merchant is not null then
   if p_firebase is null or p_merchant is null then raise exception 'Both fields required'; end if;
   insert into emilock_private.integration_targets values(p_shop,p_firebase,p_merchant)
   on conflict(shop) do update set firebase=excluded.firebase,merchant=excluded.merchant;
   perform emilock_private.write_compliance_audit(p_shop,null,'owner','integration.targets_updated',null,null,'{}');
 end if;
 select jsonb_build_object('firebase',firebase,'merchant',merchant) into result
 from emilock_private.integration_targets where shop=p_shop;
 return coalesce(result,'{"firebase":"","merchant":""}'::jsonb);
end $$;
revoke execute on function public.integration_targets from public,anon;
grant execute on function public.integration_targets to authenticated;
