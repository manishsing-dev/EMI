-- CLI staging installer. Never return the bearer value or Google credentials.
begin;
create extension if not exists pg_net;
create extension if not exists pg_cron;
do $setup$
declare
  target constant text := 'https://zemqoiraiiuchmfukirf.supabase.co/functions/v1/push-dispatch';
begin
  if to_regclass('emilock_private.push_jobs') is null then raise exception 'Apply push delivery migration first'; end if;
  if not exists(select from vault.secrets where name='emiguard_push_endpoint') then
    perform vault.create_secret(target,'emiguard_push_endpoint');
  elsif not exists(select from vault.decrypted_secrets where name='emiguard_push_endpoint' and decrypted_secret=target) then
    raise exception 'Existing dispatch URL belongs to another environment';
  end if;
  if not exists(select from vault.secrets where name='emiguard_push_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32),'hex'),'emiguard_push_secret');
  end if;
  if not exists(select from vault.decrypted_secrets where name='emiguard_push_secret' and length(decrypted_secret) between 32 and 512) then
    raise exception 'Invalid dispatch secret';
  end if;
end $setup$;
commit;
select 'emi_digest_' || encode(sha256(convert_to(decrypted_secret,'UTF8')),'hex') as worker_digest
from vault.decrypted_secrets where name='emiguard_push_secret';
