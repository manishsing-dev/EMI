-- Transaction-only synthetic fixture. The enclosing exception handler undoes
-- every test write on success. An unexpected exception aborts the statement.
do $$
declare
 account uuid:=gen_random_uuid(); store_id uuid; other_shop uuid;
 cust uuid; device_id uuid; loan_id uuid; payment_id uuid;
 data jsonb;
 customer_login uuid:=gen_random_uuid();
 other_login uuid:=gen_random_uuid();
 other_customer uuid;
 registration jsonb;
 request_id uuid:=gen_random_uuid();
begin
 begin
  insert into auth.users(id,email,email_confirmed_at) values(account,account::text||'@example.invalid',now());
  insert into public.shops(name) values('Test workspace') returning id into store_id;
  insert into public.shops(name) values('Unrelated test workspace') returning id into other_shop;
  insert into public.members(shop,actor,role) values(store_id,account,'owner');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',account,'role','authenticated','aal','aal1')::text,true);
  set local role authenticated;
  if exists(select from public.members) then raise exception 'Password-only membership exposed'; end if;
  begin
    perform public.post_cash(store_id,gen_random_uuid(),1,'NO-MFA');
    raise exception 'Password-only session reached cash posting';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',account,'role','authenticated','aal','aal2')::text,true);
  if (select count(*) from public.shops)<>1 then raise exception 'Unexpected visible shops';end if;
  begin
    perform public.retail_snapshot(other_shop);
    raise exception 'Other shop exposed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.post_cash(other_shop,gen_random_uuid(),1,'OTHER-SHOP');
    raise exception 'Cross-shop session reached cash posting';
  exception when insufficient_privilege then null; end;
  registration:=public.enroll_device(store_id,'Main',request_id,'Test owner','9000000000','DEMO-12345','Sample','{}',true);
  if public.enroll_device(store_id,'Main',request_id,'Test owner','9000000000','DEMO-12345','Sample','{}',true)
    is distinct from registration then raise exception 'Enrollment retry failed'; end if;
  begin
    perform public.enroll_device(store_id,'Missing',gen_random_uuid(),'Test owner','9000000000','DEMO-12345','Sample','{}',true);
    raise exception 'Invalid branch accepted';
  exception when insufficient_privilege then null; end;
  cust:=(registration->>'customer')::uuid;
  device_id:=(registration->>'device')::uuid;
  if not public.can_access_kyc(store_id||'/'||cust||'/'||gen_random_uuid()||'.pdf')
    or public.can_access_kyc(other_shop||'/'||cust||'/'||gen_random_uuid()||'.pdf') then
    raise exception 'KYC policy scope mismatch';
  end if;
  insert into public.agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer)
  values(store_id,cust,device_id,2000000,500000,0,1200,6,'Flat',current_date+30,'Test owner') returning id into loan_id;
  if not exists(select 1 from public.financial_documents
    where source_id=loan_id and kind='agreement'
    and jsonb_array_length(payload->'schedule')=6
    and payload->'agreement'->>'signer'='Test owner') then
    raise exception 'Issued agreement mismatch';
  end if;
  payment_id:=public.post_cash(store_id,loan_id,10000,'PAY-001');
  if public.post_cash(store_id,loan_id,10000,' pay-001 ') is distinct from payment_id then
    raise exception 'Identical retry failed to return original payment';
  end if;
  begin
    perform public.post_cash(store_id,loan_id,20000,'pay-001');
    raise exception 'Conflicting retry accepted';
  exception when unique_violation then null; end;
  data:=public.retail_snapshot(store_id);
  if (select count(*) from public.financial_documents where kind='receipt')<>1
    or not exists(select 1 from public.financial_documents where source_id=payment_id and kind='receipt' and payload->'entry'->>'amount'='10000')
  then raise exception 'Issued receipt mismatch'; end if;
  if jsonb_array_length(data->'plan')<>6 or
    (select sum(amount) from public.installments where loan=loan_id)<>1590000 or
    (select sum(amount) from public.entries where loan=loan_id)<>10000 then raise exception 'Reconciliation failed';end if;
  insert into public.cases(shop,loan,reason) values(store_id,loan_id,'Verify hold');
  begin
    perform public.post_cash(store_id,loan_id,1,'PAY-HELD');
    raise exception 'New payment accepted on hold';
  exception when sqlstate 'EM001' then null; end;
  begin
    insert into public.entries(shop,loan,ref,amount) values(store_id,loan_id,'DIRECT-HELD',1);
    raise exception 'Direct payment accepted on hold';
  exception when sqlstate 'EM001' then null; end;
  if public.post_cash(store_id,loan_id,10000,'PAY-001') is distinct from payment_id then
    raise exception 'Prior receipt unavailable on hold';
  end if;
  insert into public.entries(shop,loan,ref,amount,undo,reason) values(store_id,loan_id,'REV-001',-10000,payment_id,'Test');
  if (select sum(amount) from public.entries where loan=loan_id)<>0 then raise exception 'Reversal failed';end if;
  if not exists(select 1 from public.financial_documents
    where kind='reversal' and payload->'entry'->>'undo'=payment_id::text)
  then raise exception 'Issued reversal missing'; end if;
  update public.cases set resolution='Resolved for testing' where shop=store_id and loan=loan_id;
  payment_id:=public.post_cash(store_id,loan_id,1590000,'PAY-FINAL');
  if public.post_cash(store_id,loan_id,1590000,'PAY-FINAL') is distinct from payment_id then
    raise exception 'Retry after payoff failed';
  end if;
  if (select sum(amount) from public.entries where loan=loan_id)<>1590000 then
    raise exception 'Payoff failed';
  end if;
  begin
    insert into public.entries(shop,loan,ref,amount) values(store_id,loan_id,'PAY-EXTRA',1);
    raise exception 'Collection after payoff was accepted';
  exception when raise_exception then
    if sqlerrm<>'Invalid payment' then raise; end if;
  end;
  if (select count(*) from public.staff_list(store_id))<>1 then raise exception 'Staff lookup failed';end if;
  reset role;
  insert into auth.users(id,email,email_confirmed_at) values
   (customer_login,customer_login::text||'@example.invalid',now()),
   (other_login,other_login::text||'@example.invalid',now());
  set local role authenticated;
  perform public.invite_customer(store_id,cust,customer_login::text||'@example.invalid');
  insert into public.customers(shop,name,phone) values(store_id,'Other customer','9000000001') returning id into other_customer;
  perform public.link_customer(store_id,other_customer,other_login::text||'@example.invalid',other_login);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',customer_login,'role','authenticated','aal','aal1')::text,true);
  perform public.claim_customer_access();
  perform public.claim_customer_access();
  data:=public.customer_statement();
  if jsonb_array_length(data)<>1 or data->0->>'id'<>loan_id::text
   or jsonb_array_length(data->0->'schedule')<>6
   or (select sum((x->>'amount')::bigint) from jsonb_array_elements(data->0->'entries') x)<>1590000
  then raise exception 'Customer statement does not reconcile'; end if;
  if exists(select from public.agreements) then raise exception 'Customer received staff access'; end if;
  data:=public.customer_document(loan_id);
  if data is null or data->>'kind'<>'agreement' or (data->'record'->'agreement') ? 'actor' then
   raise exception 'Customer agreement download incorrect'; end if;
  data:=public.customer_document(loan_id,'PAY-001');
  if data is null or data->>'kind'<>'receipt' or data->'record'->'entry'->>'amount'<>'10000' then
   raise exception 'Customer receipt download incorrect'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_login,'role','authenticated','aal','aal1')::text,true);
  if public.customer_statement()<>'[]'::jsonb then raise exception 'Other customer received another statement'; end if;
  if public.customer_document(loan_id) is not null or public.customer_document(loan_id,'PAY-001') is not null then
   raise exception 'Other customer received a financial document'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',account,'role','authenticated','aal','aal2')::text,true);
  perform public.unlink_customer(store_id,cust);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',customer_login,'role','authenticated','aal','aal1')::text,true);
  if public.customer_statement()<>'[]'::jsonb then raise exception 'Revoked customer retained access'; end if;
  if public.customer_document(loan_id) is not null then raise exception 'Revoked customer retained downloads'; end if;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',account,'role','authenticated','aal','aal2')::text,true);
  raise exception 'Discard test changes' using errcode='ZX001';
 exception when sqlstate 'ZX001' then null;
 end;
 if exists(select from auth.users where id=account) then raise exception 'Test rollback failed';end if;
end $$;
select 'passed' as staging_sql_checks;
