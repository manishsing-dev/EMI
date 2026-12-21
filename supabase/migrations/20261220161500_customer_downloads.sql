-- The caller chooses an agreement scoped to their verified customer account.
-- Passing a payment reference further narrows the result to that agreement.
create function emilock_private.customer_document(p_agreement uuid,p_reference text default null)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',f.id,'kind',f.kind,'issued_at',f.issued_at,'agreement',a.id,
 'record',case when p_reference is null then
   (f.payload - 'agreement') || jsonb_build_object('agreement',
     (f.payload->'agreement') - array['actor','shop','customer','device'])
 else (f.payload - 'entry') || jsonb_build_object('entry',
     (f.payload->'entry') - array['actor','shop'])
 end)
 from emilock_private.customer_accounts ca
 join auth.users u on u.id=ca.account and u.email_confirmed_at is not null
 join public.agreements a on a.shop=ca.shop and a.customer=ca.customer
 left join public.entries e on p_reference is not null and e.shop=a.shop and e.loan=a.id and e.ref=p_reference
 join public.financial_documents f on f.shop=a.shop and (
  (p_reference is null and f.kind='agreement' and f.source_id=a.id)
  or (p_reference is not null and f.kind in ('receipt','reversal') and f.source_id=e.id)
 )
 where ca.account=auth.uid() and a.id=p_agreement
$$;
create function public.customer_document(p_agreement uuid,p_reference text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
 select emilock_private.customer_document(p_agreement,p_reference)
$$;
revoke execute on function public.customer_document(uuid,text),
 emilock_private.customer_document(uuid,text) from public,anon;
grant execute on function public.customer_document(uuid,text),
 emilock_private.customer_document(uuid,text) to authenticated;
