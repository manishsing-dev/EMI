insert into corporate_private.role_permissions(role,permission) values
  ('company_owner','disclosure.manage'), ('company_admin','disclosure.manage'), ('hr_manager','disclosure.manage');

create table corporate_private.disclosures (
  company_id uuid not null references corporate_private.companies(company_id),
  id uuid not null default gen_random_uuid(),
  version integer not null check (version > 0),
  title text not null check (char_length(btrim(title)) between 2 and 160),
  body text not null check (char_length(btrim(body)) between 10 and 20000),
  published_by uuid not null references auth.users(id),
  published_at timestamptz not null default now(),
  primary key(company_id,id),
  unique(company_id,version)
);
create index corporate_disclosure_publisher_idx on corporate_private.disclosures(published_by);
alter table corporate_private.device_identities add unique(company_id,id);
create table corporate_private.disclosure_acknowledgements (
  company_id uuid not null,
  assignment_id uuid not null,
  disclosure_id uuid not null,
  device_identity_id uuid not null,
  acknowledged_at timestamptz not null default now(),
  primary key(company_id,assignment_id,disclosure_id),
  foreign key(company_id,assignment_id) references public.corporate_asset_assignments(company_id,id),
  foreign key(company_id,disclosure_id) references corporate_private.disclosures(company_id,id),
  foreign key(company_id,device_identity_id) references corporate_private.device_identities(company_id,id)
);
create index corporate_ack_disclosure_idx on corporate_private.disclosure_acknowledgements(company_id,disclosure_id);
create index corporate_ack_device_identity_idx on corporate_private.disclosure_acknowledgements(company_id,device_identity_id);
alter table corporate_private.disclosures enable row level security;
alter table corporate_private.disclosure_acknowledgements enable row level security;
revoke all on corporate_private.disclosures, corporate_private.disclosure_acknowledgements from public, anon, authenticated;

create function public.corporate_publish_disclosure(p_company uuid, p_title text, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  disclosure uuid;
begin
  if not corporate_private.has_company_permission(p_company,'disclosure.manage') then
    raise exception 'Disclosure management permission required' using errcode = '42501';
  end if;
  perform 1 from corporate_private.companies where company_id = p_company for update;
  insert into corporate_private.disclosures(company_id,version,title,body,published_by)
  select p_company,coalesce(max(version),0)+1,btrim(p_title),btrim(p_body),auth.uid()
  from corporate_private.disclosures where company_id = p_company
  returning id into disclosure;
  return disclosure;
end
$$;
revoke all on function public.corporate_publish_disclosure(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_publish_disclosure(uuid,text,text) to authenticated;

create function public.corporate_device_disclosure(p_identity uuid, p_credential text)
returns table(assignment_id uuid, disclosure_id uuid, version integer, title text, body text, acknowledged boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.corporate_device_profile(p_identity,p_credential);
  return query select a.id, policy.id, policy.version, policy.title, policy.body,
    exists (select 1 from corporate_private.disclosure_acknowledgements k
      where k.company_id = d.company_id and k.assignment_id = a.id and k.disclosure_id = policy.id)
  from corporate_private.device_identities d
  join public.corporate_asset_assignments a on a.company_id = d.company_id and a.asset_id = d.asset_id and a.returned_at is null
  join lateral (
    select p.id,p.version,p.title,p.body from corporate_private.disclosures p
    where p.company_id = d.company_id order by p.version desc limit 1
  ) policy on true
  where d.id = p_identity;
end
$$;
revoke all on function public.corporate_device_disclosure(uuid,text) from public, anon, authenticated;
grant execute on function public.corporate_device_disclosure(uuid,text) to anon, authenticated;

create function public.corporate_acknowledge_disclosure(p_identity uuid, p_credential text, p_assignment uuid, p_disclosure uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare
  company uuid;
  recorded timestamptz;
begin
  perform public.corporate_device_profile(p_identity,p_credential);
  select company_id into company from corporate_private.device_identities where id = p_identity;
  perform 1 from corporate_private.companies where company_id = company for update;
  perform 1 from corporate_private.device_identities d
  join public.corporate_asset_assignments a on a.company_id = d.company_id and a.asset_id = d.asset_id
  where d.id = p_identity and a.id = p_assignment and a.returned_at is null for update of a,d;
  if not found or not exists (
    select 1 from public.corporate_device_disclosure(p_identity,p_credential) d
    where d.assignment_id = p_assignment and d.disclosure_id = p_disclosure
  ) then raise exception 'Current assignment disclosure unavailable' using errcode = '42501'; end if;
  insert into corporate_private.disclosure_acknowledgements(company_id,assignment_id,disclosure_id,device_identity_id)
  values (company,p_assignment,p_disclosure,p_identity)
  on conflict do nothing;
  select acknowledged_at into recorded from corporate_private.disclosure_acknowledgements
  where company_id = company and assignment_id = p_assignment and disclosure_id = p_disclosure;
  return recorded;
end
$$;
revoke all on function public.corporate_acknowledge_disclosure(uuid,text,uuid,uuid) from public, anon, authenticated;
grant execute on function public.corporate_acknowledge_disclosure(uuid,text,uuid,uuid) to anon, authenticated;
