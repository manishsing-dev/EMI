create table corporate_private.device_policy_receipts (
  company_id uuid not null,
  identity_id uuid not null,
  policy_id uuid not null,
  outcome text not null check (outcome in ('applied','noncompliant','unsupported')),
  observed_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  primary key(company_id,identity_id,policy_id),
  foreign key(company_id,identity_id) references corporate_private.device_identities(company_id,id),
  foreign key(company_id,policy_id) references corporate_private.policy_versions(company_id,id)
);
create index corporate_receipt_policy_idx on corporate_private.device_policy_receipts(company_id,policy_id);
alter table corporate_private.device_policy_receipts enable row level security;
revoke all on corporate_private.device_policy_receipts from public, anon, authenticated;

create function corporate_private.record_verified_policy_receipt(
  p_company uuid,p_identity uuid,p_provider_reference text,p_version integer,p_outcome text,p_observed_at timestamptz
)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_observed_at is null or p_observed_at > clock_timestamp() + interval '1 minute' then
    raise exception 'Invalid provider observation time' using errcode = '22023';
  end if;
  insert into corporate_private.device_policy_receipts(company_id,identity_id,policy_id,outcome,observed_at)
  select d.company_id,d.id,p.id,p_outcome,p_observed_at
  from corporate_private.device_identities d
  join corporate_private.policy_versions p on p.company_id=d.company_id and p.version=p_version
  where d.company_id=p_company and d.id=p_identity and d.provider_device_reference=p_provider_reference
    and d.revoked_at is null and p_observed_at >= greatest(p.published_at,d.issued_at)
  on conflict (company_id,identity_id,policy_id) do update
  set outcome=excluded.outcome,observed_at=excluded.observed_at,recorded_at=now()
  where excluded.observed_at > corporate_private.device_policy_receipts.observed_at;
  if not found and not exists (
    select from corporate_private.device_policy_receipts r
    join corporate_private.device_identities d on d.company_id=r.company_id and d.id=r.identity_id
    join corporate_private.policy_versions p on p.company_id=r.company_id and p.id=r.policy_id
    where r.company_id=p_company and r.identity_id=p_identity and p.version=p_version
      and d.provider_device_reference=p_provider_reference and d.revoked_at is null
      and p_observed_at >= greatest(p.published_at,d.issued_at)
      and r.observed_at >= p_observed_at
  ) then raise exception 'Provider observation unavailable for this device and policy' using errcode = '42501'; end if;
end
$$;
revoke all on function corporate_private.record_verified_policy_receipt(uuid,uuid,text,integer,text,timestamptz)
from public, anon, authenticated;

create function corporate_private.record_verified_device_release(
  p_company uuid,p_identity uuid,p_provider_reference text,p_receipt_reference text
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_receipt_reference is null or char_length(btrim(p_receipt_reference)) not between 4 and 300 then
    raise exception 'Provider release evidence required' using errcode = '22023';
  end if;
  perform 1 from corporate_private.companies where company_id=p_company for update;
  update corporate_private.device_identities set revoked_at=clock_timestamp()
  where company_id=p_company and id=p_identity and provider_device_reference=p_provider_reference and revoked_at is null;
  if not found then return false; end if;
  insert into corporate_private.device_release_receipts(company_id,identity_id,receipt_reference)
  values (p_company,p_identity,btrim(p_receipt_reference));
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
  values (p_company,auth.uid(),p_identity,'device.provider_release_verified');
  return true;
end
$$;
revoke all on function corporate_private.record_verified_device_release(uuid,uuid,text,text) from public, anon, authenticated;

create table corporate_private.device_release_receipts (
  company_id uuid not null,
  identity_id uuid not null,
  receipt_reference text not null,
  recorded_at timestamptz not null default now(),
  primary key(company_id,identity_id),
  foreign key(company_id,identity_id) references corporate_private.device_identities(company_id,id)
);
alter table corporate_private.device_release_receipts enable row level security;
revoke all on corporate_private.device_release_receipts from public, anon, authenticated;

create function public.corporate_asset_policy_status(p_company uuid,p_asset uuid)
returns table(desired_version integer,outcome text,observed_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'asset.read') then
    raise exception 'Device policy status unavailable' using errcode = '42501';
  end if;
  return query select p.version,r.outcome,r.observed_at
  from public.corporate_assets a
  join lateral (select policy.id,policy.version from corporate_private.policy_versions policy
    where policy.company_id=a.company_id order by policy.version desc limit 1) p on true
  left join corporate_private.device_identities d on d.company_id=a.company_id and d.asset_id=a.id and d.revoked_at is null
  left join corporate_private.device_policy_receipts r on r.company_id=d.company_id and r.identity_id=d.id and r.policy_id=p.id
  where a.company_id=p_company and a.id=p_asset;
end
$$;
revoke all on function public.corporate_asset_policy_status(uuid,uuid) from public, anon, authenticated;
grant execute on function public.corporate_asset_policy_status(uuid,uuid) to authenticated;
