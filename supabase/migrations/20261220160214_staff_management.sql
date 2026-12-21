-- Only an existing MFA-verified shop owner may manage non-owner staff.
create function public.staff_list(p_shop uuid)
returns table(account uuid, staff_role text, email text)
language plpgsql stable security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or not exists(
 select 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner'
 ) then raise exception 'Forbidden' using errcode='42501'; end if;
 return query select m.actor,m.role,u.email::text from public.members m
 join auth.users u on u.id=m.actor where m.shop=p_shop order by m.role,u.email;
end $$;

create function public.set_staff(p_shop uuid,p_account uuid,p_role text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' or p_account=auth.uid()
 or p_role is null or p_role not in ('cashier','clerk','remove')
 then raise exception 'Forbidden' using errcode='42501'; end if;
 perform 1 from public.members where shop=p_shop and actor=auth.uid() and role='owner' for share;
 if not found then raise exception 'Forbidden' using errcode='42501'; end if;
 if p_role='remove' then
  delete from public.members where shop=p_shop and actor=p_account and role in ('cashier','clerk');
 else
  insert into public.members(shop,actor,role)
  select p_shop,id,p_role from auth.users where id=p_account and email_confirmed_at is not null
  on conflict(shop,actor) do update set role=excluded.role where members.role in ('cashier','clerk');
 end if;
 if not found then raise exception 'Account unavailable'; end if;
end $$;
revoke execute on function public.set_staff(uuid,uuid,text),public.staff_list(uuid) from public,anon;
grant execute on function public.set_staff(uuid,uuid,text),public.staff_list(uuid) to authenticated;
