insert into corporate_private.role_permissions(role,permission) values
  ('company_owner','organization.manage'), ('company_admin','organization.manage'),
  ('company_owner','employee.read'), ('company_admin','employee.read'),
  ('hr_manager','employee.read'), ('asset_manager','employee.read'),
  ('company_owner','employee.manage'), ('company_admin','employee.manage'), ('hr_manager','employee.manage');

create function public.corporate_create_unit(p_company uuid, p_kind text, p_name text, p_parent uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  unit uuid;
begin
  if not corporate_private.has_company_permission(p_company,'organization.manage') then
    raise exception 'Organization management permission required' using errcode = '42501';
  end if;
  case
    when p_kind = 'branch' and p_parent is null then
      insert into public.corporate_branches(company_id,name) values (p_company,btrim(p_name)) returning id into unit;
    when p_kind = 'department' and p_parent is not null then
      insert into public.corporate_departments(company_id,branch_id,name)
      values (p_company,p_parent,btrim(p_name)) returning id into unit;
    when p_kind = 'team' and p_parent is not null then
      insert into public.corporate_teams(company_id,department_id,name)
      values (p_company,p_parent,btrim(p_name)) returning id into unit;
    else raise exception 'Invalid organization unit or parent' using errcode = '22023';
  end case;
  return unit;
end
$$;
revoke all on function public.corporate_create_unit(uuid,text,text,uuid) from public, anon, authenticated;
grant execute on function public.corporate_create_unit(uuid,text,text,uuid) to authenticated;

create function public.corporate_employee_directory(p_company uuid, p_after text default null)
returns table(id uuid, employee_code text, name text, active boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'employee.read') then
    raise exception 'Employee directory permission required' using errcode = '42501';
  end if;
  return query select e.id,e.employee_code,e.name,e.active from public.corporate_employees e
  where e.shop = p_company and (p_after is null or e.employee_code > p_after)
  order by e.employee_code limit 50;
end
$$;
revoke all on function public.corporate_employee_directory(uuid,text) from public, anon, authenticated;
grant execute on function public.corporate_employee_directory(uuid,text) to authenticated;

create table public.corporate_asset_assignments (
  company_id uuid not null,
  id uuid not null default gen_random_uuid(),
  asset_id uuid not null,
  employee_id uuid not null,
  assigned_at timestamptz not null default now(),
  assigned_by uuid not null,
  returned_at timestamptz,
  returned_by uuid,
  primary key(company_id,id),
  foreign key(company_id,asset_id) references public.corporate_assets(company_id,id),
  foreign key(company_id,employee_id) references public.corporate_employees(shop,id),
  check ((returned_at is null) = (returned_by is null)),
  check (returned_at is null or returned_at >= assigned_at)
);
create unique index corporate_asset_one_assignment on public.corporate_asset_assignments(company_id,asset_id)
where returned_at is null;
create index corporate_assignments_asset_history_idx on public.corporate_asset_assignments(company_id,asset_id,assigned_at desc);
create index corporate_assignments_employee_history_idx on public.corporate_asset_assignments(company_id,employee_id,assigned_at desc);
alter table public.corporate_asset_assignments enable row level security;
revoke all on public.corporate_asset_assignments from public, anon, authenticated;
grant select on public.corporate_asset_assignments to authenticated;
create policy corporate_asset_assignment_read on public.corporate_asset_assignments for select to authenticated
  using (corporate_private.has_company_permission(company_id,'asset.read')
    or corporate_private.has_company_permission(company_id,'employee.read'));

create function public.corporate_save_employee(p_company uuid, p_employee uuid, p_name text, p_employee_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  employee uuid;
begin
  if not corporate_private.has_company_permission(p_company,'employee.manage') then
    raise exception 'Employee management permission required' using errcode = '42501';
  end if;
  if p_employee is null then
    insert into public.corporate_employees(shop,name,employee_code)
    values (p_company,btrim(p_name),btrim(p_employee_code)) returning id into employee;
  else
    update public.corporate_employees set name = btrim(p_name), employee_code = btrim(p_employee_code), updated_at = now()
    where shop = p_company and id = p_employee returning id into employee;
    if not found then raise exception 'Employee unavailable' using errcode = '42501'; end if;
  end if;
  return employee;
end
$$;
revoke all on function public.corporate_save_employee(uuid,uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_save_employee(uuid,uuid,text,text) to authenticated;

create function public.corporate_change_asset_assignment(p_company uuid, p_asset uuid, p_employee uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  current_assignment public.corporate_asset_assignments%rowtype;
  new_assignment uuid;
  changed_at timestamptz;
begin
  if not corporate_private.has_company_permission(p_company,'asset.manage') then
    raise exception 'Asset management permission required' using errcode = '42501';
  end if;
  perform 1 from public.corporate_assets where company_id = p_company and id = p_asset for update;
  if not found then raise exception 'Asset unavailable' using errcode = '42501'; end if;
  if p_employee is not null then
    perform 1 from public.corporate_employees where shop = p_company and id = p_employee and active for update;
    if not found then raise exception 'Active employee unavailable' using errcode = '42501'; end if;
  end if;
  select * into current_assignment from public.corporate_asset_assignments
  where company_id = p_company and asset_id = p_asset and returned_at is null;
  if current_assignment.employee_id is not distinct from p_employee then return current_assignment.id; end if;
  changed_at := clock_timestamp();
  update public.corporate_asset_assignments set returned_at = changed_at, returned_by = auth.uid()
  where company_id = p_company and id = current_assignment.id;
  if p_employee is not null then
    insert into public.corporate_asset_assignments(company_id, asset_id, employee_id, assigned_at, assigned_by)
    values (p_company,p_asset,p_employee,changed_at,auth.uid()) returning id into new_assignment;
  end if;
  return new_assignment;
end
$$;
revoke all on function public.corporate_change_asset_assignment(uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.corporate_change_asset_assignment(uuid,uuid,uuid) to authenticated;

create function public.corporate_offboard_employee(p_company uuid, p_employee uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  changed_at timestamptz;
begin
  if not corporate_private.has_company_permission(p_company,'employee.manage') then
    raise exception 'Employee management permission required' using errcode = '42501';
  end if;
  update public.corporate_employees set active = false, updated_at = clock_timestamp()
  where shop = p_company and id = p_employee;
  if not found then raise exception 'Employee unavailable' using errcode = '42501'; end if;
  changed_at := clock_timestamp();
  update public.corporate_asset_assignments set returned_at = changed_at, returned_by = auth.uid()
  where company_id = p_company and employee_id = p_employee and returned_at is null;
end
$$;
revoke all on function public.corporate_offboard_employee(uuid,uuid) from public, anon, authenticated;
grant execute on function public.corporate_offboard_employee(uuid,uuid) to authenticated;
