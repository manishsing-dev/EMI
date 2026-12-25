-- Keep the assignment picker contract while offering a searchable directory.
create function public.corporate_search_employees(
  p_company uuid,p_query text default '',p_after text default null,p_status text default 'all'
)
returns table(id uuid,employee_code text,name text,active boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  query text := lower(btrim(coalesce(p_query,'')));
begin
  if not corporate_private.has_company_permission(p_company,'employee.read') then
    raise exception 'Employee directory permission required' using errcode = '42501';
  end if;
  if char_length(query) > 120 or p_status is null or p_status not in ('all','active','offboarded') then
    raise exception 'Invalid employee search' using errcode = '22023';
  end if;
  return query select e.id,e.employee_code,e.name,e.active from public.corporate_employees e
  where e.shop=p_company and (p_after is null or e.employee_code>p_after)
    and (p_status='all' or e.active=(p_status='active'))
    and (query='' or starts_with(lower(e.name),query) or starts_with(lower(e.employee_code),query))
  order by e.employee_code limit 51;
end
$$;
revoke all on function public.corporate_search_employees(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.corporate_search_employees(uuid,text,text,text) to authenticated;
