import {readdirSync,readFileSync,writeFileSync,mkdirSync} from "node:fs";
const dir="supabase/migrations/";
const names=readdirSync(dir).filter(n=>/^\d{14}_\w+\.sql$/.test(n)).sort();
if(names.length!==34||names[19].slice(0,14)!=="20261222170000")throw Error("Recheck migration boundary");
let sql=`-- EMIGuard staging 21-34
begin;
set local lock_timeout='4s';
set local statement_timeout='45s';
do $guard$ begin
if (select array_agg(version::text order by version) from supabase_migrations.schema_migrations) is distinct from array[${names.slice(0,20).map(n=>"'"+n.slice(0,14)+"'")}]::text[]
then raise exception 'Unexpected staging history'; end if;
if not exists(select 1 from pg_publication where pubname='supabase_realtime' and not puballtables)
then raise exception 'Missing Realtime publication'; end if;
end $guard$;
`;
for(const name of names.slice(20)){
 const body=readFileSync(dir+name,"utf8").replace(/^\uFEFF/,"");
 if(/^\s*(commit|rollback|begin)\s*;/im.test(body))throw Error(name);
 sql+="\n-- "+name+"\n"+body+"\ninsert into supabase_migrations.schema_migrations(version,name) values ('"+name.slice(0,14)+"','"+name.slice(15,-4)+"');\n";
}
sql+=`
do $verify$ begin
if (select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename in ('access_signals','workspace_signals'))<>2 then raise exception 'Publication mismatch';end if;
if exists(select 1 from pg_class where oid in ('public.workspace_signals'::regclass,'public.access_signals'::regclass) and (not relrowsecurity or has_table_privilege('anon',oid,'select') or not has_table_privilege('authenticated',oid,'select'))) then raise exception 'Signal ACL mismatch';end if;
end $verify$;
`;
mkdirSync("supabase/.temp",{recursive:true});
for(const mode of ["rollback","commit"])writeFileSync("supabase/.temp/"+mode+".txt",sql+(mode==="commit"?"notify pgrst,'reload schema';\n":"")+mode+";\nselect 'EMIGUARD_"+mode.toUpperCase()+"' as result,count(*) as versions from supabase_migrations.schema_migrations;");
