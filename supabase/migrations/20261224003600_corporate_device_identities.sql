create table corporate_private.device_identities (
  company_id uuid not null,
  asset_id uuid not null,
  id uuid primary key default gen_random_uuid(),
  credential_digest bytea not null unique,
  provider_device_reference text not null check (char_length(btrim(provider_device_reference)) between 1 and 300),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  foreign key(company_id,asset_id) references public.corporate_assets(company_id,id),
  unique(company_id,provider_device_reference),
  check (expires_at > issued_at)
);
create unique index corporate_device_one_active_identity on corporate_private.device_identities(company_id,asset_id)
where revoked_at is null;
alter table corporate_private.device_identities enable row level security;
revoke all on corporate_private.device_identities from public, anon, authenticated;

-- Intended for a trusted provider integration after enrollment evidence exists.
-- There is no public issuance or reservation exchange endpoint.
create function corporate_private.bind_verified_device(
  p_company uuid, p_asset uuid, p_reservation uuid, p_provider_device_reference text
)
returns table(identity_id uuid, credential text)
language plpgsql security definer set search_path = '' as $$
declare
  secret text;
  issued uuid;
  checked_at timestamptz;
  capacity bigint;
begin
  perform 1 from corporate_private.companies c join public.shops s on s.id = c.company_id
  where c.company_id = p_company and c.state = 'active' and s.management_mode = 'corporate_mdm'
  for update of c;
  if not found then raise exception 'Company unavailable for device binding' using errcode = '42501'; end if;
  checked_at := clock_timestamp();
  if not exists (select 1 from corporate_private.enrollment_reservations
    where company_id = p_company and asset_id = p_asset and id = p_reservation and expires_at > checked_at)
  then raise exception 'Enrollment reservation unavailable' using errcode = '42501'; end if;
  select coalesce(sum(seats), 0) into capacity from corporate_private.license_allocations
  where company_id = p_company and expires_at > checked_at;
  if (select count(*) from corporate_private.device_identities
      where company_id = p_company and revoked_at is null) >= capacity then
    raise exception 'No active enrollment seats remain' using errcode = '22023';
  end if;
  secret := encode(extensions.gen_random_bytes(32),'hex');
  insert into corporate_private.device_identities(company_id,asset_id,credential_digest,provider_device_reference,issued_at,expires_at)
  values (p_company,p_asset,extensions.digest(secret,'sha256'),btrim(p_provider_device_reference),checked_at,checked_at + interval '90 days')
  returning id into issued;
  delete from corporate_private.enrollment_reservations where company_id = p_company and asset_id = p_asset;
  return query select issued, secret;
end
$$;
revoke all on function corporate_private.bind_verified_device(uuid,uuid,uuid,text) from public, anon, authenticated;

create or replace function public.corporate_reserve_asset_enrollment(p_company uuid, p_asset uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  deadline timestamptz;
  reservation uuid;
  capacity bigint;
  allocated bigint;
begin
  if not corporate_private.has_company_permission(p_company,'asset.manage') then
    raise exception 'Enrollment reservation permission required' using errcode = '42501';
  end if;
  perform 1 from corporate_private.companies where company_id = p_company for update;
  if not corporate_private.has_company_permission(p_company,'asset.manage') then
    raise exception 'Enrollment reservation permission required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.corporate_assets where company_id = p_company and id = p_asset) then
    raise exception 'Asset unavailable in this company' using errcode = '42501';
  end if;
  if exists (select 1 from corporate_private.device_identities where company_id = p_company and asset_id = p_asset and revoked_at is null) then
    raise exception 'Asset already has a device identity' using errcode = '22023';
  end if;
  deadline := clock_timestamp();
  select id into reservation from corporate_private.enrollment_reservations
  where company_id = p_company and asset_id = p_asset and expires_at > deadline;
  if found then return reservation; end if;
  select coalesce(sum(seats), 0) into capacity from corporate_private.license_allocations
  where company_id = p_company and expires_at > deadline;
  select count(*) into allocated from corporate_private.device_identities
  where company_id = p_company and revoked_at is null;
  if allocated + (select count(*) from corporate_private.enrollment_reservations
      where company_id = p_company and expires_at > deadline) >= capacity then
    raise exception 'No unreserved enrollment seats are available' using errcode = '22023';
  end if;
  insert into corporate_private.enrollment_reservations(company_id,asset_id,requested_by,created_at,expires_at)
  values (p_company,p_asset,auth.uid(),deadline,deadline + interval '15 minutes')
  on conflict (company_id,asset_id) do update set
    id = excluded.id, requested_by = excluded.requested_by, created_at = excluded.created_at, expires_at = excluded.expires_at
  returning id into reservation;
  return reservation;
end
$$;

create function public.corporate_device_profile(p_identity uuid, p_credential text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  profile jsonb;
begin
  if p_credential is null or p_credential !~ '^[0-9a-f]{64}$' then
    raise exception 'Device credential unavailable' using errcode = '42501';
  end if;
  select jsonb_build_object('company_name',s.name,'asset_tag',a.asset_tag,'device_name',a.display_name)
    into profile
  from corporate_private.device_identities d
  join public.corporate_assets a on a.company_id = d.company_id and a.id = d.asset_id
  join public.shops s on s.id = d.company_id
  where d.id = p_identity and d.credential_digest = extensions.digest(p_credential,'sha256')
    and d.revoked_at is null and d.expires_at > now() and s.management_mode = 'corporate_mdm';
  if not found then raise exception 'Device credential unavailable' using errcode = '42501'; end if;
  return profile;
end
$$;
revoke all on function public.corporate_device_profile(uuid,text) from public, anon, authenticated;
grant execute on function public.corporate_device_profile(uuid,text) to anon, authenticated;
