-- Optional hosted hook. Configure Vault and enable pg_net and pg_cron before installing.
-- No bearer tokens or business data are included in the event body.
create or replace function emilock_private.run_push_worker() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text; dispatch_secret text;
begin
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='emiguard_push_endpoint';
 select decrypted_secret into dispatch_secret from vault.decrypted_secrets where name='emiguard_push_secret';
 if endpoint !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/push-dispatch$'
    or endpoint is null or coalesce(length(dispatch_secret),0)<32 then return; end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('x-dispatch-secret',dispatch_secret,'Content-Type','application/json'),body:='{}'::jsonb,timeout_milliseconds:=30000);
end $$;
revoke execute on function emilock_private.run_push_worker from public,anon,authenticated;
create or replace function emilock_private.enqueue_push_dispatch() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform emilock_private.run_push_worker();
 return null;
exception when others then
 -- Queue remains durable. The scheduled drain retries even if pg_net was unavailable.
 return null;
end $$;
drop trigger if exists dispatch_inserted_push on emilock_private.push_jobs;
create trigger dispatch_inserted_push after insert on emilock_private.push_jobs
for each statement execute function emilock_private.enqueue_push_dispatch();
select cron.schedule('emiguard-push-drain','* * * * *',
  'select emilock_private.run_push_worker() where exists(select 1 from emilock_private.push_jobs where state in (''waiting'',''sending'') and next_attempt<=now())');
