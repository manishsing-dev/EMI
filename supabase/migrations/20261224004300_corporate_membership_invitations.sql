insert into corporate_private.role_permissions(role,permission) values ('company_owner','membership.manage');

create table corporate_private.company_invitations (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references corporate_private.companies(company_id),
  email text not null check (char_length(email) between 3 and 254),
  role text not null check (role in ('company_admin','it_admin','hr_manager','asset_manager','auditor','viewer')),
  issued_by uuid not null references auth.users(id),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  redeemed_at timestamptz,
  revoked_at timestamptz,
  unique(company_id,email)
);
create index corporate_invites_issuer_idx on corporate_private.company_invitations(issued_by);
create index corporate_invites_email_idx on corporate_private.company_invitations(email);
alter table corporate_private.company_invitations enable row level security;
revoke all on corporate_private.company_invitations from public, anon, authenticated;

create function public.corporate_invite_member(p_company uuid, p_email text, p_role text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  normalized text := lower(btrim(p_email));
  invitation uuid;
begin
  if not corporate_private.has_company_permission(p_company,'membership.manage') then
    raise exception 'Membership management permission required' using errcode = '42501';
  end if;
  if normalized is null or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'A valid email is required' using errcode = '22023';
  end if;
  if exists (select 1 from auth.users where id = auth.uid() and lower(email) = normalized) then
    raise exception 'You cannot invite your own account' using errcode = '42501';
  end if;
  insert into corporate_private.company_invitations(company_id,email,role,issued_by)
  values (p_company,normalized,p_role,auth.uid())
  on conflict (company_id,email) do update set
    id = gen_random_uuid(), role = excluded.role, issued_by = excluded.issued_by,
    issued_at = now(), expires_at = now() + interval '7 days', revoked_at = null, redeemed_at = null
  returning id into invitation;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
  values (p_company,auth.uid(),invitation,'membership.invited');
  return invitation;
end
$$;
revoke all on function public.corporate_invite_member(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_invite_member(uuid,text,text) to authenticated;

create function public.corporate_accept_invitation(p_invitation uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  candidate corporate_private.company_invitations%rowtype;
  verified_email text;
begin
  if (auth.jwt()->>'aal') is distinct from 'aal2' then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  select lower(email) into verified_email from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
  select m.* into candidate from corporate_private.company_invitations m
  join corporate_private.companies c on c.company_id = m.company_id
  join public.shops s on s.id = c.company_id
  where m.id = p_invitation and m.email = verified_email and m.issued_by <> auth.uid()
    and m.redeemed_at is null and m.revoked_at is null and m.expires_at > now()
    and c.state = 'active' and s.management_mode = 'corporate_mdm'
  for update of m;
  if not found then raise exception 'Invitation unavailable' using errcode = '42501'; end if;
  if not exists (select from corporate_private.memberships
    where company_id = candidate.company_id and actor_id = candidate.issued_by
      and role = 'company_owner' and revoked_at is null) then
    raise exception 'Invitation unavailable' using errcode = '42501';
  end if;
  insert into corporate_private.memberships(company_id,actor_id,role)
  values (candidate.company_id,auth.uid(),candidate.role)
  on conflict (company_id,actor_id) do nothing;
  if not found then raise exception 'A membership already exists. Contact the company owner.' using errcode = '22023'; end if;
  update corporate_private.company_invitations set redeemed_at = now() where id = candidate.id;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
  values (candidate.company_id,auth.uid(),candidate.id,'membership.accepted');
  return candidate.company_id;
end
$$;
revoke all on function public.corporate_accept_invitation(uuid) from public, anon, authenticated;
grant execute on function public.corporate_accept_invitation(uuid) to authenticated;
