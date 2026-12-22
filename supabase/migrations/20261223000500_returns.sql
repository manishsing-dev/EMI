-- Financial history keeps the original device. A completed return frees only
-- the inventory assignment and never rewrites an agreement or its receipts.
alter table public.agreements add column return_closed_at timestamptz;
drop index public.agreements_active_device_uniq;
create unique index agreements_active_device_uniq on public.agreements(device)
 where voided_at is null and return_closed_at is null;
create table emilock_private.return_cases(
 id uuid primary key default gen_random_uuid(), shop uuid not null,loan uuid not null,
 foreign key(shop,loan) references public.agreements(shop,id),
 condition text not null check(condition in ('resalable','damaged','defective')),
 reason text not null check(length(reason) between 5 and 500),
 refund bigint not null check(refund>=0), replacement uuid,
 foreign key(shop,replacement) references public.devices(shop,id),
 opened timestamptz not null default now(),submitted uuid not null,
 state text not null default 'requested' check(state in ('requested','approved','rejected','completed')),
 decided_by uuid,decided_at timestamptz,decision text,
 completed_at timestamptz,completed_by uuid,payout_ref text,payout_mode text,
 unique(shop,payout_ref)
);
create unique index one_return_per_sale on emilock_private.return_cases(loan) where state<>'rejected';
create index return_history on emilock_private.return_cases(shop,opened desc);
revoke all on emilock_private.return_cases from public,anon,authenticated;
create trigger signal_returns after insert or update on emilock_private.return_cases for each row execute function emilock_private.signal_workspace('inventory');

create function emilock_private.prevent_retired_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.agreements where id=new.loan and (voided_at is not null or return_closed_at is not null))
 then raise exception 'Agreement no longer assigned to this device' using errcode='22023'; end if;
 return new;
end $$;
create trigger retired_device_token before insert or update on emilock_private.device_enrollment_tokens
 for each row execute function emilock_private.prevent_retired_assignment();
create trigger retired_device_command before insert on public.device_control_commands
 for each row when(new.action in ('request_partial_restriction','request_full_restriction'))
 execute function emilock_private.prevent_retired_assignment();

create function public.return_console(p_shop uuid,p_action text default 'list',p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare staff text; a public.agreements; r emilock_private.return_cases; snap record; cash emilock_private.tills;
 note text:=trim(coalesce(p_data->>'reason','')); ref text:=upper(trim(coalesce(p_data->>'reference','')));
 method text:=p_data->>'mode'; replace_id uuid; original public.devices;
begin
 select role into staff from public.members where shop=p_shop and actor=auth.uid();
 if (auth.jwt()->>'aal') is distinct from 'aal2' or coalesce(staff,'') not in ('owner','cashier')
   or (staff<>'owner' and p_action not in ('list','request'))
 then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_action is null or p_action not in ('list','request','approve','reject','complete') then raise exception 'Invalid operation'; end if;
 if p_action<>'list' then
   if p_action='request' then
     select * into a from public.agreements where shop=p_shop and id=(p_data->>'loan')::uuid and voided_at is null and return_closed_at is null for update;
   else
     select * into r from emilock_private.return_cases where shop=p_shop and id=(p_data->>'id')::uuid for update;
     if not found then raise exception 'Case unavailable'; end if;
     select * into a from public.agreements where shop=p_shop and id=r.loan and voided_at is null and return_closed_at is null for update;
   end if;
   if not found then raise exception 'Agreement unavailable'; end if;
   select * into original from public.devices where shop=p_shop and id=a.device for update;
   select * into snap from emilock_private.loan_compliance_snapshot(p_shop,a.id);
   if p_action<>'complete' and length(note) not between 5 and 500 then raise exception 'Provide a reason (5–500 characters)'; end if;
   if p_action='request' then
     if (p_data->>'verified') is distinct from 'true' or (p_data->>'device')::uuid is distinct from a.device
       or (p_data->>'customer')::uuid is distinct from a.customer then raise exception 'Verify customer and device'; end if;
     replace_id:=nullif(p_data->>'replacement','')::uuid;
     if replace_id is not null and (coalesce((p_data->>'refund')::bigint,-1)<>0 or not exists(
       select 1 from public.devices where shop=p_shop and id=replace_id and not sold and archived_at is null and branch=original.branch))
       then raise exception 'Choose an available same-branch replacement without a refund'; end if;
     if (p_data->>'refund')::bigint>a.price then raise exception 'Refund exceeds the original sale price'; end if;
     insert into emilock_private.return_cases(shop,loan,condition,reason,refund,replacement,submitted)
     values(p_shop,a.id,p_data->>'condition',note,(p_data->>'refund')::bigint,replace_id,auth.uid()) returning * into r;
   elsif p_action in ('approve','reject') then
     if r.state<>'requested' then raise exception 'Already reviewed'; end if;
     if r.submitted=auth.uid() and p_action='approve' then raise exception 'Independent approval required' using errcode='42501'; end if;
     if p_action='approve' then
       if snap.on_hold or snap.balance<>0 then raise exception 'Resolve disputes and settle the balance before approval'; end if;
       if original.returned_at is null then perform emilock_private.record_device_return(p_shop,a.device,r.reason); end if;
     end if;
     update emilock_private.return_cases set state=case when p_action='approve' then 'approved' else 'rejected' end,
       decided_by=auth.uid(),decided_at=now(),decision=note where id=r.id returning * into r;
   else
     if r.state<>'approved' or snap.on_hold or snap.balance<>0 then raise exception 'Verify approval, disputes and settlement'; end if;
     if exists(select 1 from emilock_private.device_enrollment_tokens where loan=a.id)
       or (exists(select 1 from public.device_heartbeats where loan=a.id) and not exists(select 1 from emilock_private.release_receipts where loan=a.id))
     then raise exception 'Device removal confirmation required'; end if;
     if length(ref) not between 5 and 100 or coalesce(method,'') not in ('cash','upi','bank_transfer','handover')
       or (r.refund=0)<>(method='handover') then raise exception 'Provide the correct payout method and unique reference'; end if;
     if method='cash' then
       update emilock_private.tills set revision=revision+1 where shop=p_shop and branch=original.branch and operator=auth.uid() and state='open' returning * into cash;
       if not found then raise exception 'Open your till at the original branch first'; end if;
       insert into emilock_private.till_events(till,revision,kind,amount,actor,note)
         values(cash.id,cash.revision,'refund',-r.refund,auth.uid(),'Return '||r.id::text||' · '||ref);
     end if;
     if r.replacement is not null then
       update public.devices set sold=true where shop=p_shop and id=r.replacement and not sold and archived_at is null and branch=original.branch;
       if not found then raise exception 'Replacement no longer available'; end if;
     end if;
     update public.agreements set return_closed_at=now() where id=a.id;
     if r.condition='resalable' then
       update public.devices set sold=false,returned_at=null,return_reason=null where id=a.device;
     else
       update public.devices set archived_at=now() where id=a.device;
     end if;
     update emilock_private.return_cases set state='completed',completed_at=now(),completed_by=auth.uid(),
       payout_ref=ref,payout_mode=method where id=r.id returning * into r;
   end if;
   perform emilock_private.write_compliance_audit(p_shop,a.id,staff,'return.'||r.state,null,null,
    jsonb_build_object('case',r.id,'refund',r.refund,'condition',r.condition,'reference',r.payout_ref,'reason',note,'replacement',r.replacement));
 end if;
 return (select coalesce(jsonb_agg(to_jsonb(x) order by opened desc),'[]') from
   (select c.*,c.submitted=auth.uid() as mine from emilock_private.return_cases c
    where c.shop=p_shop order by c.opened desc limit 100) x);
end $$;
revoke execute on function public.return_console from public,anon;
grant execute on function public.return_console to authenticated;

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
  has_loan boolean;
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
  order by d.sold desc
  limit 1;

  if not found then
    return jsonb_build_object('match', 'none');
  end if;

  select exists (
    select 1 from public.agreements a
    where a.shop = p_shop and a.device = existing.id and a.voided_at is null and a.return_closed_at is null
  ) into has_loan;

  if existing.sold or has_loan then
    return jsonb_build_object(
      'match', 'duplicate_sold',
      'device_id', existing.id,
      'model', existing.model,
      'serial_tail', existing.serial_tail,
      'imei1_tail', existing.imei1_tail,
      'branch', existing.branch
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
    'branch', existing.branch
  );
end $$;

create or replace function emilock_private.record_device_return(
  p_shop uuid,
  p_device uuid,
  p_reason text
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  active_loan uuid;
  snap record;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if coalesce(length(trim(p_reason)), 0) not between 3 and 500 then
    raise exception 'Return reason is required' using errcode = '22023';
  end if;
  select id into active_loan from public.agreements where shop = p_shop and device = p_device and voided_at is null and return_closed_at is null for update;
  if found then
    select * into snap from emilock_private.loan_compliance_snapshot(p_shop, active_loan);
    if snap.balance > 0 then
      raise exception 'Cannot return device while loan balance remains unpaid' using errcode = 'EM110';
    end if;
    if not exists(select 1 from emilock_private.release_receipts where loan=active_loan) and
       (exists(select 1 from public.device_heartbeats where shop=p_shop and loan=active_loan)
        or exists(select 1 from public.agreements where id=active_loan and (enrollment_status in ('verified','device_enrolled') or enrollment_token_issued_at is not null))
        or exists(select 1 from public.device_management_status where loan=active_loan and enrollment_mode='device_owner_dpc')) then
      raise exception 'Confirm management release before recording this return' using errcode='22023';
    end if;
  end if;
  update public.devices
  set returned_at = now(), return_reason = trim(p_reason)
  where shop = p_shop and id = p_device and returned_at is null;
  if not found then raise exception 'Device unavailable' using errcode = '42501'; end if;
  perform emilock_private.write_compliance_audit(
    p_shop, active_loan, 'owner', 'inventory.returned', null, null,
    jsonb_build_object('device', p_device, 'reason', trim(p_reason))
  );
end $$;
