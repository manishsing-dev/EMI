alter table public.corporate_employees
  add column unit_id uuid,
  add column work_email text check (length(work_email)<=254 and work_email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  add column job_title text check(length(job_title)<=100),
  add foreign key(shop,unit_id) references public.corporate_departments(company_id,id);
create index corporate_unit_people on public.corporate_employees(shop,unit_id,employee_code);
create unique index corporate_work_email on public.corporate_employees(shop,lower(work_email)) where active and work_email is not null;

alter table corporate_private.memberships
  add column directory_branch uuid,
  add column directory_department uuid,
  add foreign key(company_id,directory_branch) references public.corporate_branches(company_id,id),
  add foreign key(company_id,directory_department) references public.corporate_departments(company_id,id),
  add check(num_nonnulls(directory_branch,directory_department)<=1);
create function corporate_private.clear_directory_scope() returns trigger language plpgsql set search_path='' as $$
begin
  if new.role is distinct from old.role or new.revoked_at is distinct from old.revoked_at then
    new.directory_branch:=null;
    new.directory_department:=null;
  end if;
  return new;
end $$;
create trigger clear_directory_scope before update on corporate_private.memberships
for each row execute function corporate_private.clear_directory_scope();

create function public.corporate_set_directory_scope(p_company uuid,p_member uuid,p_branch uuid,p_department uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'membership.manage') then
    raise exception 'Company owner required' using errcode='42501';
  end if;
  update corporate_private.memberships set directory_branch=p_branch,directory_department=p_department
    where company_id=p_company and actor_id=p_member and role='viewer' and revoked_at is null;
  if not found then raise exception 'Active viewer required' using errcode='42501'; end if;
  insert into corporate_private.workspace_activity(company_id,actor_id,resource_id,action)
    values(p_company,auth.uid(),p_member,case when p_branch is not null then 'directory.branch'
      when p_department is not null then 'directory.department' else 'directory.revoked' end);
end $$;

create function public.corporate_people(p_company uuid,p_query text default '',p_status text default 'all',p_after text default null,p_unit uuid default null)
returns table(id uuid,employee_code text,name text,active boolean,unit_id uuid,unit_name text,job_title text,work_email text,phone text)
language plpgsql stable security definer set search_path='' as $$
declare
  full_read boolean:=corporate_private.has_company_permission(p_company,'employee.read');
  contacts boolean:=corporate_private.has_company_permission(p_company,'employee.manage');
  branch uuid;
  dept uuid;
  q text:=lower(btrim(coalesce(p_query,'')));
begin
  if not corporate_private.has_company_permission(p_company,'organization.read') then
    raise exception 'Company access required' using errcode='42501';
  end if;
  if not full_read then
    select directory_branch,directory_department into branch,dept from corporate_private.memberships
      where company_id=p_company and actor_id=auth.uid() and role='viewer' and revoked_at is null;
    if branch is null and dept is null then return; end if;
  end if;
  if length(q)>120 or p_status is null or p_status not in ('all','active','offboarded') then
    raise exception 'Invalid filter' using errcode='22023';
  end if;
  return query select e.id,e.employee_code,e.name,e.active,e.unit_id,d.name,e.job_title,
    case when contacts then e.work_email end,case when contacts then e.phone end
  from public.corporate_employees e left join public.corporate_departments d on d.company_id=e.shop and d.id=e.unit_id
  where e.shop=p_company and (full_read or (e.active and (d.branch_id=branch or d.id=dept)))
    and (p_unit is null or e.unit_id=p_unit) and (p_after is null or e.employee_code>p_after)
    and (p_status='all' or e.active=(p_status='active'))
    and (q='' or starts_with(lower(e.name),q) or starts_with(lower(e.employee_code),q))
  order by e.employee_code limit 51;
end $$;

create function public.corporate_save_profile(p_company uuid,p_employee uuid,p_name text,p_employee_code text,p_unit uuid,p_title text,p_email text,p_phone text)
returns uuid language plpgsql security definer set search_path='' as $$
declare person uuid;
begin
  person:=public.corporate_save_employee(p_company,p_employee,p_name,p_employee_code);
  update public.corporate_employees set unit_id=p_unit,job_title=nullif(btrim(p_title),''),
    work_email=nullif(lower(btrim(p_email)),''),phone=coalesce(btrim(p_phone),'')
    where shop=p_company and id=person and active;
  if not found then raise exception 'Active employee required' using errcode='42501'; end if;
  return person;
end $$;

create function public.corporate_offboard_batch(p_company uuid,p_ids uuid[])
returns int language plpgsql security definer set search_path='' as $$
declare person uuid;
begin
  if not corporate_private.has_company_permission(p_company,'employee.manage') then
    raise exception 'Employee manager required' using errcode='42501';
  end if;
  if coalesce(cardinality(p_ids),0) not between 1 and 50 then raise exception 'Select 1 to 50 employees' using errcode='22023'; end if;
  perform 1 from public.corporate_employees where shop=p_company and active and id=any(p_ids) order by id for update;
  if (select count(*) from public.corporate_employees where shop=p_company and active and id=any(p_ids))<>cardinality(p_ids)
    then raise exception 'Employee selection changed' using errcode='42501'; end if;
  foreach person in array p_ids loop perform public.corporate_offboard_employee(p_company,person); end loop;
  return cardinality(p_ids);
end $$;

revoke all on function corporate_private.clear_directory_scope() from public,anon,authenticated;
revoke all on function public.corporate_people(uuid,text,text,text,uuid),public.corporate_set_directory_scope(uuid,uuid,uuid,uuid),
  public.corporate_save_profile(uuid,uuid,text,text,uuid,text,text,text),public.corporate_offboard_batch(uuid,uuid[]) from public,anon,authenticated;
grant execute on function public.corporate_people(uuid,text,text,text,uuid),public.corporate_set_directory_scope(uuid,uuid,uuid,uuid),
  public.corporate_save_profile(uuid,uuid,text,text,uuid,text,text,text),public.corporate_offboard_batch(uuid,uuid[]) to authenticated;
