-- Migration #19: Phase 4 QR Enrollment Sessions, Device Metadata & Registered Devices Overview
-- Clearly distinguishes 4 QR types, enforces single-use expiring hashed credentials,
-- separates requested vs. independently verified device state, and preserves all RBI-2026 guards.

-- 1. Non-PII device compatibility & provider metadata on public.devices
alter table public.devices
  add column if not exists android_version text not null default '' check (length(android_version) <= 40),
  add column if not exists firmware_version text not null default '' check (length(firmware_version) <= 120),
  add column if not exists selected_provider text not null default 'simulated' check (
    selected_provider in (
      'simulated',
      'managed_device_test',
      'official_device_lock_manager',
      'authorized_oem',
      'unsupported'
    )
  );

grant select(android_version, firmware_version, selected_provider) on public.devices to authenticated;

-- 2. Single-use, expiring, tenant-bound QR enrollment sessions (hashed only)
create table if not exists emilock_private.enrollment_qr_sessions (
  id uuid primary key default gen_random_uuid(),
  shop uuid not null,
  loan uuid not null,
  device uuid not null,
  customer uuid not null,
  qr_kind text not null check (
    qr_kind in (
      'device_registration',
      'customer_link',
      'managed_test_enrollment',
      'official_dlc_partner'
    )
  ),
  code_sha256 text not null unique check (code_sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'issued' check (status in ('issued', 'consumed', 'expired', 'revoked')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  revoked_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  foreign key (shop, loan) references public.agreements(shop, id),
  foreign key (shop, device) references public.devices(shop, id),
  foreign key (shop, customer) references public.customers(shop, id)
);

create index if not exists enrollment_qr_sessions_lookup_idx
  on emilock_private.enrollment_qr_sessions(shop, loan, qr_kind, status);

alter table emilock_private.enrollment_qr_sessions enable row level security;
revoke all on emilock_private.enrollment_qr_sessions from public, anon, authenticated;

-- 3. Issue a single-use expiring QR session (revokes prior unconsumed session of same loan + kind)
create or replace function emilock_private.issue_qr_session(
  p_shop uuid,
  p_loan uuid,
  p_qr_kind text,
  p_ttl_minutes int default 1440
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  ag public.agreements%rowtype;
  v_ttl int := greatest(5, least(10080, coalesce(p_ttl_minutes, 1440)));
  v_raw text;
  v_hash text;
  v_exp timestamptz := now() + make_interval(mins => v_ttl);
  v_id uuid;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if p_qr_kind not in ('device_registration', 'customer_link', 'managed_test_enrollment', 'official_dlc_partner') then
    raise exception 'Invalid QR type' using errcode = '22023';
  end if;

  select * into ag from public.agreements where shop = p_shop and id = p_loan;
  if not found then raise exception 'Agreement unavailable' using errcode = '42501'; end if;

  -- Revoke previous active sessions of the same type for this agreement
  update emilock_private.enrollment_qr_sessions
  set status = 'revoked', revoked_at = now()
  where shop = p_shop and loan = p_loan and qr_kind = p_qr_kind and status = 'issued';

  v_raw := encode(pg_catalog.sha256(convert_to(gen_random_uuid()::text || ':' || p_qr_kind || ':' || clock_timestamp()::text, 'UTF8')), 'hex');
  v_hash := encode(pg_catalog.sha256(convert_to(v_raw, 'UTF8')), 'hex');

  insert into emilock_private.enrollment_qr_sessions(
    shop, loan, device, customer, qr_kind, code_sha256, status, expires_at, created_by
  )
  values (p_shop, p_loan, ag.device, ag.customer, p_qr_kind, v_hash, 'issued', v_exp, auth.uid())
  returning id into v_id;

  perform emilock_private.write_compliance_audit(
    p_shop, p_loan, 'owner', 'qr_session.issued', null, p_qr_kind,
    jsonb_build_object('session_id', v_id, 'expires_at', v_exp)
  );

  return jsonb_build_object(
    'session_id', v_id,
    'loan_id', p_loan,
    'device_id', ag.device,
    'customer_id', ag.customer,
    'qr_kind', p_qr_kind,
    'code', v_raw,
    'expires_at', v_exp,
    'commercial_authorized', false,
    'note', 'QR scan alone does NOT verify Android Device Owner enrollment or commercial financing authorization.'
  );
end $$;

create or replace function public.issue_qr_session(
  p_shop uuid,
  p_loan uuid,
  p_qr_kind text,
  p_ttl_minutes int default 1440
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.issue_qr_session(p_shop, p_loan, p_qr_kind, p_ttl_minutes);
$$;

-- 4. Validate and consume a single-use QR session strictly once (tenant & kind checked)
create or replace function emilock_private.validate_and_consume_qr_session(
  p_shop uuid,
  p_qr_kind text,
  p_code text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_code text := trim(coalesce(p_code, ''));
  v_hash text;
  rec emilock_private.enrollment_qr_sessions%rowtype;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role = 'owner'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  if v_code !~ '^[a-f0-9]{64}$' then
    raise exception 'Invalid QR session code format' using errcode = '22023';
  end if;

  v_hash := encode(pg_catalog.sha256(convert_to(v_code, 'UTF8')), 'hex');

  select * into rec
  from emilock_private.enrollment_qr_sessions
  where shop = p_shop and code_sha256 = v_hash
  for update;

  if not found then
    raise exception 'QR session not found in this shop' using errcode = '42501';
  end if;
  if rec.qr_kind <> p_qr_kind then
    raise exception 'QR session type mismatch' using errcode = '22023';
  end if;
  if rec.status = 'revoked' then
    raise exception 'QR session has been revoked' using errcode = '22023';
  end if;
  if rec.status = 'consumed' then
    raise exception 'QR session was already consumed' using errcode = '23505';
  end if;
  if rec.expires_at <= now() then
    update emilock_private.enrollment_qr_sessions set status = 'expired' where id = rec.id;
    raise exception 'QR session has expired' using errcode = '22023';
  end if;

  update emilock_private.enrollment_qr_sessions
  set status = 'consumed', consumed_at = now()
  where id = rec.id;

  perform emilock_private.write_compliance_audit(
    p_shop, rec.loan, 'owner', 'qr_session.consumed', 'issued', 'consumed',
    jsonb_build_object('session_id', rec.id, 'qr_kind', rec.qr_kind)
  );

  return jsonb_build_object(
    'session_id', rec.id,
    'loan_id', rec.loan,
    'device_id', rec.device,
    'customer_id', rec.customer,
    'qr_kind', rec.qr_kind,
    'consumed_at', now(),
    'management_verified', false,
    'note', 'Session validated once. Device heartbeat ACK is still required to verify enrollment.'
  );
end $$;

create or replace function public.validate_and_consume_qr_session(
  p_shop uuid,
  p_qr_kind text,
  p_code text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select emilock_private.validate_and_consume_qr_session(p_shop, p_qr_kind, p_code);
$$;

-- 5. Server-authoritative paginated Registered Devices Overview (separates requested vs. verified state!)
create or replace function emilock_private.list_registered_devices_overview(
  p_shop uuid,
  p_search text default '',
  p_status text default '',
  p_limit int default 12,
  p_offset int default 0
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(lower(trim(coalesce(p_search, ''))), '');
  v_status text := nullif(trim(coalesce(p_status, '')), '');
  v_limit int := greatest(1, least(100, coalesce(p_limit, 12)));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_items jsonb;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists (
    select 1 from public.members where shop = p_shop and actor = auth.uid() and role in ('owner', 'cashier')
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;

  select count(*)::int into v_total
  from public.devices d
  left join public.agreements a on a.shop = d.shop and a.device = d.id
  left join public.customers c on c.shop = a.shop and c.id = a.customer
  where d.shop = p_shop
    and (v_status is null or coalesce(a.enrollment_status, 'unassigned') = v_status)
    and (
      v_q is null
      or lower(coalesce(d.brand, '') || ' ' || d.model || ' ' || d.branch || ' ' || coalesce(c.name, '') || ' ' || d.serial_tail)
        like '%' || v_q || '%'
    );

  select coalesce(jsonb_agg(to_jsonb(sub)), '[]') into v_items
  from (
    select
      d.id as device_id,
      d.brand,
      d.model,
      d.serial_tail,
      d.imei1_tail,
      d.branch,
      d.source as inventory_source,
      d.sold,
      d.android_version,
      d.firmware_version,
      d.selected_provider,
      a.id as loan_id,
      a.enrollment_reference,
      coalesce(a.enrollment_status, 'unassigned') as enrollment_status,
      a.enrollment_note,
      c.id as customer_id,
      c.name as customer_name,
      c.phone_tail as customer_phone_tail,
      case when a.id is not null then emilock_private.derive_compliance_state(a.shop, a.id) else 'UNASSIGNED' end as requested_state,
      hb.applied_state as verified_device_state,
      hb.app_version as verified_app_version,
      hb.recorded_at as last_communication_at,
      compat.overall_status as compatibility_status,
      (select count(*)::int from emilock_private.enrollment_qr_sessions qs
       where qs.shop = d.shop and qs.loan = a.id and qs.status = 'issued' and qs.expires_at > now()) as active_qr_sessions
    from public.devices d
    left join public.agreements a on a.shop = d.shop and a.device = d.id
    left join public.customers c on c.shop = a.shop and c.id = a.customer
    left join lateral (
      select h.applied_state, h.app_version, h.recorded_at
      from public.device_heartbeats h
      where h.shop = d.shop and h.device = d.id
      order by h.recorded_at desc
      limit 1
    ) hb on true
    left join lateral (
      select r.overall_status
      from public.device_compatibility_registry r
      where r.shop = d.shop
        and lower(r.model) = lower(d.model)
      order by r.updated_at desc
      limit 1
    ) compat on true
    where d.shop = p_shop
      and (v_status is null or coalesce(a.enrollment_status, 'unassigned') = v_status)
      and (
        v_q is null
        or lower(coalesce(d.brand, '') || ' ' || d.model || ' ' || d.branch || ' ' || coalesce(c.name, '') || ' ' || d.serial_tail)
          like '%' || v_q || '%'
      )
    order by hb.recorded_at desc nulls last, d.model asc
    limit v_limit offset v_offset
  ) sub;

  return jsonb_build_object('total', v_total, 'items', v_items);
end $$;

create or replace function public.list_registered_devices_overview(
  p_shop uuid,
  p_search text default '',
  p_status text default '',
  p_limit int default 12,
  p_offset int default 0
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select emilock_private.list_registered_devices_overview(p_shop, p_search, p_status, p_limit, p_offset);
$$;

revoke execute on function
  emilock_private.issue_qr_session(uuid, uuid, text, int),
  public.issue_qr_session(uuid, uuid, text, int),
  emilock_private.validate_and_consume_qr_session(uuid, text, text),
  public.validate_and_consume_qr_session(uuid, text, text),
  emilock_private.list_registered_devices_overview(uuid, text, text, int, int),
  public.list_registered_devices_overview(uuid, text, text, int, int)
  from public, anon, authenticated;

grant execute on function
  emilock_private.issue_qr_session(uuid, uuid, text, int),
  public.issue_qr_session(uuid, uuid, text, int),
  emilock_private.validate_and_consume_qr_session(uuid, text, text),
  public.validate_and_consume_qr_session(uuid, text, text),
  emilock_private.list_registered_devices_overview(uuid, text, text, int, int),
  public.list_registered_devices_overview(uuid, text, text, int, int)
  to authenticated;
