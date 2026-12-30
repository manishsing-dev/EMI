use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use std::time::Duration;

// Critical PostgreSQL contracts; absence is a deployment-readiness failure,
// never a reason to create fake rows or bypass authorization.
const REQUIRED_FUNCTIONS: &[&str] = &[
    "public.retail_snapshot(uuid)",
    "public.post_cash(uuid,uuid,bigint,text)",
    "public.device_report_capabilities_by_token(uuid,text,jsonb)",
    "public.corporate_effective_policy_by_token(uuid,text)",
    "public.corporate_enterprise_recovery_by_token(uuid,text)",
    "public.corporate_enterprise_recovery_status(uuid,uuid)",
];

// The fleet review depends on these typed, RLS-protected read columns. Keep the
// list aligned with the explicit frontend projection, not the entire table.
const REQUIRED_CAPABILITY_COLUMNS: &[(&str, &str)] = &[
    ("shop", "uuid"),
    ("loan", "uuid"),
    ("verified_at", "timestamp with time zone"),
    ("device_owner_active", "boolean"),
    ("lock_task_permitted", "boolean"),
    ("wipe_supported", "boolean"),
    ("ring_notifications_enabled", "boolean"),
    ("ring_alarm_channel_ready", "boolean"),
    ("location_permission_granted", "boolean"),
    ("location_gps_enabled", "boolean"),
    ("location_network_enabled", "boolean"),
    ("fcm_token_registered", "boolean"),
    ("background_sync_ready", "boolean"),
    ("battery_optimization_exempt", "boolean"),
    ("amapi_linked", "boolean"),
];

pub async fn pool(options: PgConnectOptions, max: u32) -> Result<PgPool, sqlx::Error> {
    PgPoolOptions::new()
        .max_connections(max)
        .min_connections(0)
        .acquire_timeout(Duration::from_secs(2))
        .idle_timeout(Some(Duration::from_secs(60)))
        .max_lifetime(Some(Duration::from_secs(900)))
        .connect_with(options)
        .await
}

/// Verify production does not accidentally use a data or administrative role.
pub async fn readiness_role_safe(pool: &PgPool) -> bool {
    matches!(sqlx::query_scalar::<_,bool>(
        "select not r.rolsuper and not r.rolbypassrls and not r.rolcreatedb and not r.rolcreaterole
         and not exists(select 1 from pg_roles x where (x.rolsuper or x.rolbypassrls or x.rolname in ('authenticated','service_role'))
           and pg_has_role(current_user,x.oid,'MEMBER'))
         from pg_roles r where r.rolname=current_user"
    ).fetch_one(pool).await,Ok(true))
}

/// The gateway has a least-privilege readiness connection, not a service role.
/// All existing tenant/business writes use validated PostgREST/RLS contracts.
pub async fn ready(pool: &PgPool) -> bool {
    let expected = REQUIRED_FUNCTIONS
        .iter()
        .map(|name| (*name).to_owned())
        .collect::<Vec<_>>();
    let (columns, types): (Vec<&str>, Vec<&str>) = REQUIRED_CAPABILITY_COLUMNS.iter().copied().unzip();
    // Catalog-only probe: it is possible to inspect schema/ACLs without reading
    // a single tenant record or granting the readiness login any business role.
    let result = tokio::time::timeout(
        Duration::from_secs(3),
        sqlx::query_scalar::<_, bool>(
            "with capability as (
               select oid, relrowsecurity, relkind from pg_catalog.pg_class
               where oid = to_regclass('public.device_capabilities')
             ), required_column as (
               select * from unnest($2::text[], $3::text[]) as r(name, type_name)
             )
             select
               not exists(select 1 from unnest($1::text[]) required(signature)
                          where to_regprocedure(required.signature) is null)
               and exists(select 1 from capability where relrowsecurity and relkind = 'r')
               and not exists(
                 select 1 from required_column r where not exists(
                   select 1 from capability c join pg_catalog.pg_attribute a on a.attrelid=c.oid
                   where a.attname=r.name and a.attnum>0 and not a.attisdropped
                     and a.atttypid = to_regtype(r.type_name)
                     and has_column_privilege('authenticated', c.oid, a.attnum, 'SELECT')
                     and not has_column_privilege('anon', c.oid, a.attnum, 'SELECT')
                 )
               )
               and coalesce(has_function_privilege('authenticated',
                    to_regprocedure('public.corporate_enterprise_recovery_status(uuid,uuid)'), 'EXECUTE'), false)
               and not coalesce(has_function_privilege('anon',
                    to_regprocedure('public.corporate_enterprise_recovery_status(uuid,uuid)'), 'EXECUTE'), true)",
        )
        .bind(expected)
        .bind(columns)
        .bind(types)
        .fetch_one(pool),
    )
    .await;
    matches!(result, Ok(Ok(true)))
}
