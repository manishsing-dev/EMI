insert into corporate_private.role_permissions(role,permission) values
  ('company_owner','settings.manage'), ('company_admin','settings.manage'),
  ('company_owner','audit.read'), ('company_admin','audit.read'), ('auditor','audit.read');

create table corporate_private.workspace_activity (
  company_id uuid not null references corporate_private.companies(company_id),
  id uuid not null default gen_random_uuid(),
  actor_id uuid,
  resource_id uuid,
  action text not null,
  occurred_at timestamptz not null default clock_timestamp(),
  primary key(company_id,id)
);
create index corporate_workspace_activity_page_idx on corporate_private.workspace_activity(company_id,occurred_at desc,id desc);
alter table corporate_private.workspace_activity enable row level security;
revoke all on corporate_private.workspace_activity from public, anon, authenticated;

create function corporate_private.audit_workspace_activity()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  record_data jsonb := to_jsonb(new);
  company uuid := coalesce(record_data->>'company_id',record_data->>'shop')::uuid;
begin
  if exists (select from corporate_private.companies where company_id = company) then
    insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
    values (company,auth.uid(),(record_data->>'id')::uuid,tg_argv[0] || '.' || lower(tg_op));
  end if;
  return new;
end
$$;
revoke all on function corporate_private.audit_workspace_activity() from public, anon, authenticated;

create trigger corporate_activity_assets after insert or update on public.corporate_assets
for each row execute function corporate_private.audit_workspace_activity('asset');
create trigger corporate_activity_employees after insert or update on public.corporate_employees
for each row execute function corporate_private.audit_workspace_activity('employee');
create trigger corporate_activity_assignments after insert or update on public.corporate_asset_assignments
for each row execute function corporate_private.audit_workspace_activity('assignment');
create trigger corporate_activity_allocations after insert on corporate_private.license_allocations
for each row execute function corporate_private.audit_workspace_activity('allocation');
create trigger corporate_activity_disclosures after insert on corporate_private.disclosures
for each row execute function corporate_private.audit_workspace_activity('disclosure');
create trigger corporate_activity_settings after insert or update on public.corporate_company_settings
for each row execute function corporate_private.audit_workspace_activity('settings');
create trigger corporate_activity_branches after insert or update on public.corporate_branches
for each row execute function corporate_private.audit_workspace_activity('branch');
create trigger corporate_activity_departments after insert or update on public.corporate_departments
for each row execute function corporate_private.audit_workspace_activity('department');
create trigger corporate_activity_teams after insert or update on public.corporate_teams
for each row execute function corporate_private.audit_workspace_activity('team');

create function public.corporate_recent_activity(p_company uuid)
returns table(id uuid,resource_id uuid,action text,occurred_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'audit.read') then
    raise exception 'Audit permission required' using errcode = '42501';
  end if;
  return query select e.id,e.resource_id,e.action,e.occurred_at
  from corporate_private.workspace_activity e where e.company_id = p_company
  order by e.occurred_at desc,e.id desc limit 30;
end
$$;
revoke all on function public.corporate_recent_activity(uuid) from public, anon, authenticated;
grant execute on function public.corporate_recent_activity(uuid) to authenticated;

create function public.corporate_save_support(p_company uuid, p_support_phone text, p_return_message text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'settings.manage') then
    raise exception 'Settings permission required' using errcode = '42501';
  end if;
  if p_support_phone is null or p_support_phone !~ '^[+0-9() .-]{0,32}$'
    or p_return_message is null or char_length(btrim(p_return_message)) not between 3 and 300
  then raise exception 'Invalid support details' using errcode = '22023'; end if;
  insert into public.corporate_company_settings(shop,support_phone,return_message,lock_screen_fields)
  values (p_company,btrim(p_support_phone),btrim(p_return_message),'{}'::jsonb)
  on conflict (shop) do update set support_phone = excluded.support_phone,
    return_message = excluded.return_message, updated_at = now();
end
$$;
revoke all on function public.corporate_save_support(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_save_support(uuid,text,text) to authenticated;

create function public.corporate_company_support(p_company uuid)
returns table(support_phone text,return_message text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'organization.read') then
    raise exception 'Company support settings unavailable' using errcode = '42501';
  end if;
  return query select s.support_phone,s.return_message
  from public.corporate_company_settings s where s.shop = p_company;
end
$$;
revoke all on function public.corporate_company_support(uuid) from public, anon, authenticated;
grant execute on function public.corporate_company_support(uuid) to authenticated;
