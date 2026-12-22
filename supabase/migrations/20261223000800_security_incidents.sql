create table emilock_private.security_incidents (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  kind text not null check (kind in ('lost','stolen','recovered')),
  reason text not null check (length(reason) between 5 and 500),
  actor uuid not null,
  created_at timestamptz not null default now(),
  foreign key (shop,loan) references public.agreements(shop,id)
);
create index security_incidents_sale on emilock_private.security_incidents(shop,loan,created_at desc);
revoke all on emilock_private.security_incidents from public,anon,authenticated;

create function public.sale_security_incidents(p_shop uuid,p_loan uuid,p_kind text default null,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare latest text;
begin
  if auth.jwt()->>'aal' is distinct from 'aal2' or not exists (
    select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
  ) then raise exception 'Owner MFA required' using errcode='42501'; end if;
  perform 1 from public.agreements where shop=p_shop and id=p_loan for update;
  if not found then raise exception 'Sale unavailable'; end if;
  if p_kind is not null then
    select kind into latest from emilock_private.security_incidents
    where shop=p_shop and loan=p_loan order by created_at desc,id desc limit 1;
    if (p_kind='recovered' and coalesce(latest,'') not in ('lost','stolen'))
       or (p_kind in ('lost','stolen') and latest in ('lost','stolen')) then
      raise exception 'Incident already open or recovery unavailable';
    end if;
    insert into emilock_private.security_incidents(shop,loan,kind,reason,actor)
      values(p_shop,p_loan,p_kind,trim(p_reason),auth.uid());
  end if;
  return coalesce((select jsonb_agg(to_jsonb(history) order by created_at desc,id desc) from (
    select id,kind,reason,actor,created_at from emilock_private.security_incidents
    where shop=p_shop and loan=p_loan order by created_at desc,id desc limit 50
  ) history),'[]'::jsonb);
end $$;
revoke all on function public.sale_security_incidents(uuid,uuid,text,text) from public,anon;
grant execute on function public.sale_security_incidents(uuid,uuid,text,text) to authenticated;

create trigger signal_security_incident after insert on emilock_private.security_incidents
for each row execute function emilock_private.signal_workspace('devices');

create function public.security_incident_index(p_shop uuid,p_kind text,p_sale uuid,p_offset integer)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if auth.jwt()->>'aal' is distinct from 'aal2' or not exists (
    select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
  ) then raise exception 'Owner MFA required' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(to_jsonb(page) order by created_at desc,id desc) from (
    select id,loan,kind,created_at from (
      select distinct on (loan) id,loan,kind,created_at
      from emilock_private.security_incidents
      where shop=p_shop and (p_sale is null or loan=p_sale)
      order by loan,created_at desc,id desc
    ) latest
    where p_kind is null or kind=p_kind
    order by created_at desc,id desc limit 21 offset greatest(0,p_offset)
  ) page),'[]'::jsonb);
end $$;
revoke all on function public.security_incident_index(uuid,text,uuid,integer) from public,anon;
grant execute on function public.security_incident_index(uuid,text,uuid,integer) to authenticated;
