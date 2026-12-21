export const shop = "00000000-0000-4000-8000-000000000001";
export const bootstrap = `
create role authenticated;
create role anon;
create schema auth;
create function auth.uid() returns uuid language sql stable as 'select current_setting(''demo.uid'')::uuid';
grant usage on schema auth to authenticated;
set demo.uid='${shop}';
`;
export const session = `set demo.uid='${shop}';set role authenticated;set timezone='Asia/Kolkata';`;
export const seed = `
set timezone='Asia/Kolkata';
insert into shops values ('${shop}','Metro Mobiles');
insert into members values ('${shop}','${shop}','owner');
do $$
declare c uuid; d uuid; l uuid; n text; m text; k int; a int; offset_days int;
begin
for i in 0..107 loop
 n:=(array['Aarav','Priya','Rohan','Sneha','Vikram','Ananya','Aditya','Neha','Karan','Diya','Arjun','Meera'])[1+i%12]||' '||(array['Shah','Patel','Joshi','Gupta','Sharma','Mehta','Kapoor','Desai','Rao'])[1+i/12];
 m:=(array['Samsung Galaxy A55','iPhone 15','OnePlus Nord 4','Redmi Note 13','Vivo V30','Google Pixel 8','Samsung Galaxy S24'])[1+i%7];
 insert into devices(shop,model,serial,branch) values('${shop}',m,'DEMO'||(83451+i),case when i%3=1 then 'Satellite' else 'Navrangpura' end) returning id into d;
 if i>=96 then continue; end if;
 insert into customers(shop,name,phone) values('${shop}',n,(9000000000+i)::text) returning id into c;
 a:= (1800+(i*17%48)*100)*100;
 k:=case when i%9=0 then 6 else 3 end;
 offset_days:=case when i%9=0 then 0 when i%8=0 then -(1+i%14) when i%5=0 then 0 else 1+(i*7)%24 end;
 insert into agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer,accepted_at) values('${shop}',c,d,a*6+500000,500000,0,0,6,'Flat',(current_date+offset_days)-make_interval(months=>k),n,current_date-interval '8 months') returning id into l;
 for j in 1..k loop
 insert into entries(shop,loan,ref,amount,posted) values('${shop}',l,'RC-'||(11000+i*10+j),a,current_date-((k-j)*30+((i*13+i/6*7)%30))+interval '1 minute' * i);
 end loop;
end loop;
end $$;`;
