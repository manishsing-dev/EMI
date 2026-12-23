-- Run with authorized catalog access. Returns metadata only, never account data.
with expected(signature) as (
  values
    ('public.issue_qr_session(uuid,uuid,text,integer)'),
    ('public.redeem_customer_qr_link(text)'),
    ('public.claim_customer_access()'),
    ('public.customer_statement()'),
    ('public.customer_device_policy()'),
    ('emilock_private.redeem_customer_qr_link(text)'),
    ('emilock_private.customer_statement()')
), routes as (
  select signature, to_regprocedure(signature) as oid from expected
)
select signature, oid is not null as present,
       has_function_privilege('anon', oid, 'EXECUTE') as anonymous_execute,
       has_function_privilege('authenticated', oid, 'EXECUTE') as authenticated_execute,
       case when signature = 'emilock_private.redeem_customer_qr_link(text)'
            then position('v_linked_match' in pg_get_functiondef(oid)) > 0
       end as linked_account_fix
from routes order by signature;
