create function public.corporate_workspace_context(p_company uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select public.corporate_workspace_summary(p_company) || public.corporate_directory_access(p_company)
    || jsonb_build_object('report_read',corporate_private.has_company_permission(p_company,'report.read'))
$$;
create index corporate_asset_history on public.corporate_asset_assignments(company_id,asset_id,assigned_at desc);
create function public.corporate_inventory_page(p_company uuid,p_query text default '',p_state text default 'all',p_after text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  q text:=lower(btrim(coalesce(p_query,'')));
  people boolean:=corporate_private.has_company_permission(p_company,'employee.read');
  result jsonb;
begin
  if not corporate_private.has_company_permission(p_company,'asset.read') then raise exception 'Inventory access required' using errcode='42501'; end if;
  if length(q)>160 or p_state is null or p_state not in ('all','assigned','available','reserved','bound','expired') then
    raise exception 'Invalid filter' using errcode='22023'; end if;
  select coalesce(jsonb_agg(row order by row.asset_tag),'[]'::jsonb) into result from (
    select a.id,a.asset_tag,a.display_name,b.name branch_name,x.id is not null assigned,
      case when people then e.employee_code end employee_code,
      case when d.expires_at<=now() then 'expired' when d.id is not null then 'bound'
        when r.id is not null then 'reserved' else 'inventory' end enrollment
    from public.corporate_assets a
    left join public.corporate_branches b on b.company_id=a.company_id and b.id=a.branch_id
    left join public.corporate_asset_assignments x on x.company_id=a.company_id and x.asset_id=a.id and x.returned_at is null
    left join public.corporate_employees e on people and e.shop=x.company_id and e.id=x.employee_id
    left join corporate_private.device_identities d on d.company_id=a.company_id and d.asset_id=a.id and d.revoked_at is null
    left join corporate_private.enrollment_reservations r on r.company_id=a.company_id and r.asset_id=a.id and r.expires_at>now()
    where a.company_id=p_company and (p_after is null or a.asset_tag>p_after)
      and (q='' or starts_with(lower(a.asset_tag),q) or starts_with(lower(a.display_name),q)
        or starts_with(lower(b.name),q) or starts_with(lower(e.employee_code),q))
      and (p_state='all' or (p_state='assigned' and x.id is not null) or (p_state='available' and x.id is null)
        or (p_state='reserved' and r.id is not null) or (p_state='bound' and d.expires_at>now())
        or (p_state='expired' and d.expires_at<=now()))
    order by a.asset_tag limit 26
  ) row;
  return jsonb_build_object('assets',result,'usage',(select to_jsonb(l) from public.corporate_license_usage(p_company) l));
end $$;
create function public.corporate_saas_asset_history(p_company uuid,p_asset uuid)
returns table(employee_code text,assigned_at timestamptz,returned_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  if not corporate_private.has_company_permission(p_company,'asset.read') or not corporate_private.has_company_permission(p_company,'employee.read')
    then raise exception 'Asset and employee access required' using errcode='42501'; end if;
  return query select e.employee_code,x.assigned_at,x.returned_at from public.corporate_asset_assignments x
    join public.corporate_employees e on e.shop=x.company_id and e.id=x.employee_id
    where x.company_id=p_company and x.asset_id=p_asset order by x.assigned_at desc,x.id desc limit 50;
end $$;
revoke all on function public.corporate_workspace_context(uuid),public.corporate_inventory_page(uuid,text,text,text),
  public.corporate_saas_asset_history(uuid,uuid) from public,anon,authenticated;
grant execute on function public.corporate_workspace_context(uuid),public.corporate_inventory_page(uuid,text,text,text),
  public.corporate_saas_asset_history(uuid,uuid) to authenticated;
