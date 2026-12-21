-- Run separately in the verified project's SQL editor as an administrator.
-- Replace all three NULL values before execution. No private keys belong here.
do $$
declare
 account_id uuid := null;
 shop_name text := null;
 branch_names text[] := null;
 new_shop uuid;
begin
 if coalesce(trim(shop_name),'')='' or branch_names is null or
 not exists(select 1 from auth.users where id=account_id and email_confirmed_at is not null)
 then raise exception 'Provide a verified user UUID, shop name and branches'; end if;
 if exists(select 1 from public.shops where lower(name)=lower(trim(shop_name)))
 then raise exception 'Review existing shop first'; end if;
 insert into public.shops(name,branches) values(trim(shop_name),branch_names) returning id into new_shop;
 insert into public.members(shop,actor,role) values(new_shop,account_id,'owner');
end $$;
