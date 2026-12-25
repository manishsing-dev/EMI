create function corporate_private.branding_company(p_name text)
returns uuid language sql immutable set search_path = '' as $$
  select case when p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/branding/logo[.](png|jpg|webp)$'
    then split_part(p_name,'/',1)::uuid end
$$;
revoke all on function corporate_private.branding_company(text) from public, anon, authenticated;
grant execute on function corporate_private.branding_company(text) to authenticated;

create policy corporate_branding_media_read on storage.objects for select to authenticated using (
  bucket_id = 'corporate-private-media' and
  corporate_private.has_company_permission(corporate_private.branding_company(name),'organization.read')
);
create policy corporate_branding_media_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'corporate-private-media' and
  corporate_private.has_company_permission(corporate_private.branding_company(name),'settings.manage')
);
create policy corporate_branding_media_update on storage.objects for update to authenticated using (
  bucket_id = 'corporate-private-media' and
  corporate_private.has_company_permission(corporate_private.branding_company(name),'settings.manage')
) with check (
  bucket_id = 'corporate-private-media' and
  corporate_private.has_company_permission(corporate_private.branding_company(name),'settings.manage')
);
create policy corporate_branding_media_delete on storage.objects for delete to authenticated using (
  bucket_id = 'corporate-private-media' and
  corporate_private.has_company_permission(corporate_private.branding_company(name),'settings.manage')
);

alter table public.corporate_company_settings add column accent_color text
  check (accent_color is null or accent_color ~ '^#[0-9a-fA-F]{6}$');

create function public.corporate_company_branding(p_company uuid)
returns table(logo_path text,accent_color text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'organization.read') then
    raise exception 'Company branding unavailable' using errcode = '42501';
  end if;
  return query select case when corporate_private.branding_company(s.logo_path)=p_company
    then s.logo_path else null end, s.accent_color
  from public.corporate_company_settings s where s.shop=p_company;
end
$$;
revoke all on function public.corporate_company_branding(uuid) from public, anon, authenticated;
grant execute on function public.corporate_company_branding(uuid) to authenticated;

create function public.corporate_save_branding(p_company uuid,p_logo_path text,p_accent_color text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not corporate_private.has_company_permission(p_company,'settings.manage') then
    raise exception 'Branding permission required' using errcode = '42501';
  end if;
  if p_logo_path is not null and (corporate_private.branding_company(p_logo_path) is distinct from p_company
    or not exists (select from storage.objects where bucket_id='corporate-private-media' and name=p_logo_path)) then
    raise exception 'Company logo unavailable' using errcode = '22023';
  end if;
  insert into public.corporate_company_settings(shop,logo_path,accent_color,lock_screen_fields)
  values (p_company,p_logo_path,p_accent_color,'{}'::jsonb)
  on conflict (shop) do update set
    logo_path=excluded.logo_path,accent_color=excluded.accent_color,updated_at=now();
end
$$;
revoke all on function public.corporate_save_branding(uuid,text,text) from public, anon, authenticated;
grant execute on function public.corporate_save_branding(uuid,text,text) to authenticated;
