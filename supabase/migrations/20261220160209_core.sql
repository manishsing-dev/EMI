create table shops(id uuid primary key default gen_random_uuid(), name text not null);
create table members(shop uuid references shops, actor uuid, role text check(role in ('owner','cashier','clerk')), primary key(shop,actor));
create table customers(shop uuid references shops not null, id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name))>0), phone text not null check(phone ~ '^[0-9]{10}$'), consent_at timestamptz default now(), unique(shop,id), unique(shop,phone));
create table devices(shop uuid references shops not null,id uuid primary key default gen_random_uuid(),model text not null check(length(trim(model))>0),serial text not null check(length(trim(serial))>=5),branch text not null,unique(shop,id),unique(shop,serial));
create table agreements(shop uuid not null,id uuid primary key default gen_random_uuid(),customer uuid not null,device uuid not null unique,price bigint not null,deposit bigint not null,fee bigint not null,bps int not null,months int not null,method text not null,first_due date not null, signer text not null check(length(trim(signer))>0),accepted_at timestamptz default now(),actor uuid default auth.uid(),unique(shop,id),foreign key(shop,customer) references customers(shop,id),foreign key(shop,device) references devices(shop,id));
create table installments(shop uuid not null,loan uuid not null,seq int,due date not null,amount bigint not null check(amount>0),primary key(loan,seq),foreign key(shop,loan) references agreements(shop,id));
create index by_due on installments(shop,due);
create table entries(shop uuid not null,id uuid primary key default gen_random_uuid(),loan uuid not null,ref text not null check(length(trim(ref))>0),amount bigint not null,posted timestamptz not null default now(),actor uuid default auth.uid(),undo uuid unique references entries(id),reason text,unique(shop,ref),foreign key(shop,loan) references agreements(shop,id));
create table cases(shop uuid not null,id uuid primary key default gen_random_uuid(),loan uuid not null,reason text not null check(length(trim(reason))>0),opened timestamptz default now(),resolution text check(length(trim(resolution))>0),foreign key(shop,loan) references agreements(shop,id));

create function schedule(price bigint,deposit bigint,fee bigint,bps int,months int,method text,first_due date)
returns table(seq int,due date,amount bigint) language plpgsql immutable strict as $$
declare p numeric:=price-deposit; r numeric:=bps/120000.0; monthly numeric; total numeric;
begin
 if price>1000000000 or deposit<0 or p<months or fee not between 0 and 100000000 or bps not between 0 and 10000 or months not between 1 and 120 or method not in ('Flat','Reducing') then raise exception 'Invalid quote'; end if;
 total:=round(case when bps=0 then p when method='Flat' then p+p*bps*months/120000 else months*p*r/(1-power(1+r,-months)) end)+fee;
 monthly:=round(total/months);
 if monthly*(months-1)>=total then monthly:=floor(total/months); end if;
 return query select i,(first_due+make_interval(months=>i-1))::date,(case when i=months then total-monthly*(months-1) else monthly end)::bigint from generate_series(1,months) i;
end $$;

create function activate() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 insert into installments select new.shop,new.id,s.* from schedule(new.price,new.deposit,new.fee,new.bps,new.months,new.method,new.first_due) s;
 return new;
end $$;
create trigger activate after insert on agreements for each row execute function activate();

create function check_entry() returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare balance bigint; original bigint;
begin
 perform 1 from agreements where shop=new.shop and id=new.loan for update;
 if not found then raise exception 'Unavailable'; end if;
 select sum(amount) into balance from installments where loan=new.loan;
 select balance-coalesce(sum(amount),0) into balance from entries where loan=new.loan;
 if new.undo is null then
  if new.amount<=0 or new.amount>balance then raise exception 'Invalid payment'; end if;
 else
  select amount into original from entries where id=new.undo and loan=new.loan and undo is null;
  if original is null or new.amount<>-original or coalesce(trim(new.reason),'')='' then raise exception 'Invalid reversal'; end if;
 end if;
 return new;
end $$;
create trigger check_entry before insert on entries for each row execute function check_entry();

alter table members enable row level security;
create policy self on members for select to authenticated using(actor=auth.uid());
alter table shops enable row level security;
create policy visible on shops for select to authenticated using(id in(select shop from members));
do $$
declare t text;
begin
 foreach t in array array['customers','devices','agreements','installments','entries','cases'] loop
 execute format('alter table %I enable row level security',t);
 execute format('create policy visible on %I for select to authenticated using(shop in(select shop from members where role in (''owner'',''cashier'') or %L=''devices''))',t,t);
 if t<>'installments' then
 execute format('create policy own on %I for insert to authenticated with check(shop in(select shop from members where role=''owner''))',t);
 end if;
 end loop;
end $$;
create policy collect on entries for insert to authenticated with check(undo is null and shop in(select shop from members where role='cashier'));
create policy stock on devices for insert to authenticated with check(shop in(select shop from members where role='clerk'));
create policy resolve on cases for update to authenticated using(resolution is null and shop in(select shop from members where role='owner'));
revoke all on members,shops,customers,devices,agreements,installments,entries,cases from public,anon,authenticated;
grant select on members,shops,customers,devices,agreements,installments,entries,cases to authenticated;
grant insert(shop,name,phone) on customers to authenticated;
grant insert(shop,model,serial,branch) on devices to authenticated;
grant insert(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer) on agreements to authenticated;
grant insert(shop,loan,ref,amount,undo,reason) on entries to authenticated;
grant insert(shop,loan,reason),update(resolution) on cases to authenticated;
