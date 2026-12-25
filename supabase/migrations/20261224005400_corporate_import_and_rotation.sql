-- Atomic directory import. Existing employee IDs are never overwritten.
create function public.corporate_import_employees(p_company uuid,p_rows jsonb)
returns integer language plpgsql security definer set search_path='' as $$
declare item jsonb;
begin
  if not corporate_private.has_company_permission(p_company,'employee.manage') then
    raise exception 'Employee management permission required' using errcode='42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 then
    raise exception 'Expected 1 to 100 employees' using errcode='22023';
  end if;
  for item in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(item->'code') is distinct from 'string' or jsonb_typeof(item->'name') is distinct from 'string'
       or (item->>'code') ~ '[[:cntrl:]]' or (item->>'name') ~ '[[:cntrl:]]' then
      raise exception 'Invalid employee row' using errcode='22023';
    end if;
    perform public.corporate_save_employee(p_company,null,item->>'name',item->>'code');
  end loop;
  return jsonb_array_length(p_rows);
end $$;
revoke all on function public.corporate_import_employees(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.corporate_import_employees(uuid,jsonb) to authenticated;

-- A trusted provider must reverify the device before requesting a replacement.
create function corporate_private.rotate_verified_device(
  p_company uuid,p_asset uuid,p_identity uuid,p_reference text,p_previous_issue timestamptz
) returns text language plpgsql security definer set search_path='' as $$
declare
  replacement text := encode(extensions.gen_random_bytes(32),'hex');
  issued timestamptz;
begin
  perform 1 from corporate_private.companies c join public.shops s on s.id=c.company_id
    where c.company_id=p_company and c.state='active' and s.management_mode='corporate_mdm' for update of c;
  if not found then raise exception 'Company unavailable' using errcode='42501'; end if;
  issued := clock_timestamp();
  update corporate_private.device_identities set credential_digest=extensions.digest(replacement,'sha256'),
    issued_at=issued,expires_at=issued + interval '90 days'
  where company_id=p_company and asset_id=p_asset and id=p_identity and provider_device_reference=p_reference
    and revoked_at is null and issued_at=p_previous_issue and issued_at<issued;
  if not found then raise exception 'Invalid or stale provider binding' using errcode='42501'; end if;
  return replacement;
end $$;
revoke all on function corporate_private.rotate_verified_device(uuid,uuid,uuid,text,timestamptz) from public,anon,authenticated;
