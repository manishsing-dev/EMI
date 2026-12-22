alter table public.customers add column archived_at timestamptz;
alter table public.devices add column archived_at timestamptz;
grant select(archived_at) on public.customers,public.devices to authenticated;

-- Row locks serialize archive decisions with account linking and new sales.
create function emilock_private.guard_active_record() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform 1 from public.customers where shop=new.shop and id=new.customer and archived_at is null for update;
 if not found then raise exception 'Customer unavailable. Restore the record before use.' using errcode='22023'; end if;
 if tg_table_name='agreements' then
   perform 1 from public.devices where shop=new.shop and id=new.device and archived_at is null for update;
   if not found then raise exception 'Device unavailable. Restore the record before use.' using errcode='22023'; end if;
 end if;
 return new;
end $$;
create trigger guard_active_sale before insert on public.agreements for each row execute function emilock_private.guard_active_record();
create trigger guard_active_link before insert or update on emilock_private.customer_accounts for each row execute function emilock_private.guard_active_record();

create function emilock_private.archive_records(p_shop uuid,p_kind text,p_ids uuid[],p_archive boolean,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
declare target uuid; previous timestamptz; next_date timestamptz:=case when p_archive then now() end;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
   select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 if coalesce(p_kind,'') not in ('customer','device') or coalesce(cardinality(p_ids),0) not between 1 and 100
   or p_archive is null or coalesce(length(trim(p_reason)),0) not between 5 and 500
 then raise exception 'Select 1–100 records and give a reason (5–500 characters)' using errcode='22023'; end if;
 for target in select distinct id from unnest(p_ids) as ids(id) order by id loop
   if p_kind='customer' then
     select archived_at into previous from public.customers where shop=p_shop and id=target for update;
     if not found then raise exception 'Customer unavailable' using errcode='42501'; end if;
     if p_archive and (exists(select 1 from public.agreements where shop=p_shop and customer=target)
       or exists(select 1 from emilock_private.customer_accounts where shop=p_shop and customer=target))
     then raise exception 'Customer has an agreement or linked account' using errcode='22023'; end if;
     update public.customers set archived_at=next_date where shop=p_shop and id=target;
   else
     select archived_at into previous from public.devices where shop=p_shop and id=target and not sold for update;
     if not found then raise exception 'Unsold device unavailable' using errcode='42501'; end if;
     if p_archive and (exists(select 1 from public.agreements where shop=p_shop and device=target)
       or exists(select 1 from emilock_private.device_enrollment_tokens where shop=p_shop and device=target))
     then raise exception 'Device has financing history' using errcode='22023'; end if;
     update public.devices set archived_at=next_date where shop=p_shop and id=target;
   end if;
   if (previous is not null)=p_archive then raise exception 'Record state changed. Refresh and retry.'; end if;
   perform emilock_private.write_compliance_audit(p_shop,null,'owner',p_kind||case when p_archive then '.archived' else '.restored' end,
     null,null,jsonb_build_object('record',target,'reason',trim(p_reason)));
 end loop;
end $$;
create function public.archive_records(p_shop uuid,p_kind text,p_ids uuid[],p_archive boolean,p_reason text)
returns void language sql security invoker set search_path='' as $$
 select emilock_private.archive_records(p_shop,p_kind,p_ids,p_archive,p_reason)
$$;
revoke execute on function public.archive_records,emilock_private.archive_records from public,anon;
grant execute on function public.archive_records,emilock_private.archive_records to authenticated;

create or replace function public.retail_snapshot(p_shop uuid) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare access_role text;
begin
  select role into access_role from public.members where shop = p_shop and actor = auth.uid();
  if access_role is null then raise exception 'Forbidden' using errcode = '42501'; end if;
  if (select count(*) from public.installments where shop = p_shop) > 20000
    or (select count(*) from public.entries where shop = p_shop) > 10000
    or (select count(*) from public.customers where shop = p_shop) > 3000
    or (select count(*) from public.devices where shop = p_shop) > 3000
    or (select count(*) from public.cases where shop = p_shop) > 2000 then
    raise exception 'Workspace capacity exceeded' using errcode = '54000';
  end if;
  return jsonb_build_object(
    'today', (now() at time zone 'Asia/Kolkata')::date,
    'role', access_role,
    'customers', coalesce((select jsonb_agg(x) from (
      select id, name, phone_tail as phone, archived_at, email, address, notes, consent_at
      from public.customers where shop = p_shop order by consent_at desc, name
    ) x), '[]'),
    'devices', coalesce((select jsonb_agg(x) from (
      select id, brand, model, serial_tail as serial, archived_at, imei1_tail, imei2_tail, branch, sold, source
      from public.devices where shop = p_shop order by model
    ) x), '[]'),
    'loans', coalesce((select jsonb_agg(x) from (
      select a.*, a.first_due as start, c.name, c.phone_tail as phone,
        d.branch, d.brand, d.model, d.serial_tail as serial,
        d.imei1_tail, d.imei2_tail, d.source as device_source,
        (a.enrollment_token_expires_at is not null and a.enrollment_token_expires_at > now()) as has_active_token
      from public.agreements a
      join public.customers c on a.customer = c.id
      join public.devices d on a.device = d.id
      where a.shop = p_shop and a.voided_at is null
      order by a.accepted_at desc
    ) x), '[]'),
    'plan', coalesce((select jsonb_agg(x) from (
      select i.loan, i.seq, i.due as day, i.amount
      from public.installments i
      join public.agreements a on a.shop = i.shop and a.id = i.loan
      where i.shop = p_shop and a.voided_at is null
      order by i.seq
    ) x), '[]'),
    'payments', coalesce((select jsonb_agg(x) from (
      select e.*, (e.posted at time zone 'Asia/Kolkata')::date as day
      from public.entries e
      join public.agreements a on a.shop = e.shop and a.id = e.loan
      where e.shop = p_shop and a.voided_at is null
      order by e.posted desc
    ) x), '[]'),
    'cases', coalesce((select jsonb_agg(x) from (
      select c.*
      from public.cases c
      join public.agreements a on a.shop = c.shop and a.id = c.loan
      where c.shop = p_shop and a.voided_at is null
      order by c.opened desc
    ) x), '[]')
  );
end $$;
