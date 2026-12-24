-- Dedicated Spare-Phone QA Fixture Mode (strictly opt-in per fictional agreement).
-- Agreements with is_qa_fixture = false ALWAYS use real installment due dates and real notices.
-- Never removes or bypasses the 30/60 DPD, formal notice, or dispute checks in
-- issue_device_control_command or DevicePolicyEngine.kt.

alter table public.agreements
  add column if not exists is_qa_fixture boolean not null default false,
  add column if not exists qa_simulated_dpd integer not null default 0
    check (qa_simulated_dpd in (0, 35, 65));

create or replace function emilock_private.loan_compliance_snapshot(p_shop uuid, p_loan uuid)
returns table(
  balance bigint,
  dpd integer,
  overdue_amount bigint,
  on_hold boolean,
  active_tier text,
  has_partial_notice boolean,
  has_full_advance_notice boolean,
  full_notice_ready_at timestamp with time zone
)
language sql stable security definer set search_path = '' as $$
  with today_ist as (
    select (now() at time zone 'Asia/Kolkata')::date as d
  ),
  paid as (
    select coalesce(sum(e.amount), 0)::bigint as amount
    from public.entries e
    where e.shop = p_shop and e.loan = p_loan
  ),
  plan as (
    select i.due, i.amount, sum(i.amount) over (order by i.seq) as cum_due
    from public.installments i
    where i.shop = p_shop and i.loan = p_loan
  ),
  unpaid as (
    select p.due, greatest(0, least(p.amount, p.cum_due - (select amount from paid)))::bigint as remaining
    from plan p
    where p.cum_due > (select amount from paid)
  ),
  latest_cmd as (
    select c.action
    from public.device_control_commands c
    where c.shop = p_shop and c.loan = p_loan
      and c.status <> 'cancelled'
      and c.action not in ('ring_phone', 'stop_ring', 'locate_device')
    order by c.seq desc
    limit 1
  ),
  earliest_full_notice as (
    select min(n.sent_at) + interval '7 days' as ready_at
    from public.device_control_notices n
    where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'full_advance_notice'
  )
  select
    coalesce((select sum(remaining) from unpaid), 0)::bigint,
    greatest(
      coalesce(greatest(0, ((select d from today_ist) - (select min(due) from unpaid))::int), 0),
      coalesce((select case when a.is_qa_fixture then a.qa_simulated_dpd else 0 end from public.agreements a where a.shop = p_shop and a.id = p_loan), 0)
    )::integer,
    coalesce((select sum(remaining) from unpaid where due < (select d from today_ist)), 0)::bigint,
    exists (
      select 1 from public.cases x
      where x.shop = p_shop and x.loan = p_loan and x.resolution is null
    ),
    case (select action from latest_cmd)
      when 'request_partial_restriction' then 'partial'
      when 'request_full_restriction' then 'full'
      when 'release_permanently' then 'released'
      else 'unrestricted'
    end,
    exists (
      select 1 from public.device_control_notices n
      where n.shop = p_shop and n.loan = p_loan and n.notice_type = 'partial_notice'
    ),
    exists (
      select 1 from public.device_control_notices n
      where n.shop = p_shop and n.loan = p_loan
        and n.notice_type = 'full_advance_notice'
        and n.sent_at <= now() - interval '7 days'
    ),
    (select ready_at from earliest_full_notice);
$$;

create or replace function emilock_private.device_control_overview(p_shop uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members
    where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  return coalesce((
    select jsonb_agg(item order by (item->>'dpd')::int desc, item->>'model' asc)
    from (
      select jsonb_build_object(
        'loan', a.id,
        'device', a.device,
        'brand', d.brand,
        'model', d.model,
        'serial_tail', d.serial_tail,
        'imei1_tail', d.imei1_tail,
        'imei2_tail', d.imei2_tail,
        'customer_name', c.name,
        'branch', d.branch,
        'balance', snap.balance,
        'dpd', snap.dpd,
        'overdue_amount', snap.overdue_amount,
        'on_hold', snap.on_hold,
        'active_tier', snap.active_tier,
        'is_qa_fixture', a.is_qa_fixture,
        'qa_simulated_dpd', a.qa_simulated_dpd,
        'compliance_state', emilock_private.derive_compliance_state(a.shop, a.id),
        'location_consent_at', a.location_consent_at,
        'handover_signed', exists (
          select 1 from public.device_handovers h where h.shop = a.shop and h.loan = a.id
        ),
        'has_partial_notice', snap.has_partial_notice,
        'has_full_advance_notice', snap.has_full_advance_notice,
        'full_notice_ready_at', snap.full_notice_ready_at,
        'latest_heartbeat', (
          select jsonb_build_object(
            'applied_state', hb.applied_state,
            'app_version', hb.app_version,
            'battery_pct', hb.battery_pct,
            'network_type', hb.network_type,
            'recorded_at', hb.recorded_at
          )
          from public.device_heartbeats hb
          where hb.shop = a.shop and hb.loan = a.id
          order by hb.recorded_at desc
          limit 1
        ),
        'latest_location', case when a.location_consent_at is not null then (
          select jsonb_build_object(
            'lat', loc.lat,
            'lng', loc.lng,
            'accuracy_m', loc.accuracy_m,
            'source', loc.source,
            'recorded_at', loc.recorded_at
          )
          from public.device_locations loc
          where loc.shop = a.shop and loc.loan = a.id
          order by loc.recorded_at desc
          limit 1
        ) else null end,
        'pending_command', (
          select jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at
          )
          from public.device_control_commands cmd
          where cmd.shop = a.shop and cmd.loan = a.id and cmd.status = 'pending'
          order by cmd.seq desc
          limit 1
        ),
        'dpc_status', (
          select jsonb_build_object(
            'enrollment_mode', st.enrollment_mode,
            'applied_tier', st.applied_tier,
            'app_version', st.app_version,
            'last_checkin_at', st.last_checkin_at
          )
          from public.device_management_status st
          where st.shop = a.shop and st.loan = a.id
        ),
        'notices', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', n.id,
            'notice_type', n.notice_type,
            'channel', n.channel,
            'note', n.note,
            'sent_at', n.sent_at
          ) order by n.sent_at desc)
          from (
            select * from public.device_control_notices n2
            where n2.shop = a.shop and n2.loan = a.id
            order by n2.sent_at desc
            limit 10
          ) n
        ), '[]'),
        'commands', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', cmd.id,
            'action', cmd.action,
            'status', cmd.status,
            'reason', cmd.reason,
            'requested_at', cmd.requested_at,
            'sla_due_at', cmd.sla_due_at,
            'completed_at', cmd.completed_at
          ) order by cmd.seq desc)
          from (
            select * from public.device_control_commands cmd2
            where cmd2.shop = a.shop and cmd2.loan = a.id
            order by cmd2.seq desc
            limit 10
          ) cmd
        ), '[]')
      ) as item
      from public.agreements a
      join public.customers c on c.shop = a.shop and c.id = a.customer
      join public.devices d on d.shop = a.shop and d.id = a.device
      cross join lateral emilock_private.loan_compliance_snapshot(a.shop, a.id) snap
      where a.shop = p_shop
    ) rows
  ), '[]');
end $$;

-- Owner AAL2 RPC to toggle simulated DPD strictly on agreements already flagged is_qa_fixture = true.
-- Production agreements (is_qa_fixture = false) are strictly rejected.
create or replace function emilock_private.set_qa_fixture_mode(
  p_shop uuid,
  p_loan uuid,
  p_enabled boolean,
  p_simulated_dpd integer default 65
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_flag boolean;
  v_dpd integer := case when p_enabled then p_simulated_dpd else 0 end;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if v_dpd not in (0, 35, 65) then
    raise exception 'Simulated DPD must be 0, 35, or 65' using errcode = '22023';
  end if;

  select is_qa_fixture into v_flag
  from public.agreements
  where shop = p_shop and id = p_loan and voided_at is null
  for update;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  if v_flag is distinct from true then
    raise exception 'Spare-Phone QA Mode is only permitted on agreements flagged is_qa_fixture = true' using errcode = '42501';
  end if;

  update public.agreements set qa_simulated_dpd = v_dpd where shop = p_shop and id = p_loan;

  if p_enabled and v_dpd >= 35 then
    if not exists (
      select 1 from public.device_control_notices
      where shop = p_shop and loan = p_loan and notice_type = 'partial_notice'
    ) then
      insert into public.device_control_notices(shop, loan, notice_type, channel, note, sent_at, actor)
      values (p_shop, p_loan, 'partial_notice', 'sms', '[QA_FIXTURE] Simulated spare-phone partial notice', now(), auth.uid());
    end if;
    if v_dpd >= 65 and not exists (
      select 1 from public.device_control_notices
      where shop = p_shop and loan = p_loan and notice_type = 'full_advance_notice' and sent_at <= now() - interval '7 days'
    ) then
      insert into public.device_control_notices(shop, loan, notice_type, channel, note, sent_at, actor)
      values (p_shop, p_loan, 'full_advance_notice', 'sms', '[QA_FIXTURE] Simulated spare-phone matured 7-day advance notice', now() - interval '8 days', auth.uid());
    end if;
  elsif not p_enabled then
    delete from public.device_control_notices
    where shop = p_shop and loan = p_loan and note like '[QA_FIXTURE]%';
  end if;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'qa_fixture.mode_updated', null, null,
    jsonb_build_object('enabled', p_enabled, 'qa_simulated_dpd', v_dpd)
  );

  return jsonb_build_object('is_qa_fixture', true, 'qa_simulated_dpd', v_dpd);
end $$;

create or replace function public.set_qa_fixture_mode(
  p_shop uuid,
  p_loan uuid,
  p_enabled boolean,
  p_simulated_dpd integer default 65
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.set_qa_fixture_mode(p_shop, p_loan, p_enabled, p_simulated_dpd);
$$;

revoke execute on function
  emilock_private.set_qa_fixture_mode(uuid, uuid, boolean, integer),
  public.set_qa_fixture_mode(uuid, uuid, boolean, integer)
from public, anon;

grant execute on function
  emilock_private.set_qa_fixture_mode(uuid, uuid, boolean, integer),
  public.set_qa_fixture_mode(uuid, uuid, boolean, integer)
to authenticated;
