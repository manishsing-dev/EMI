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
    let result = tokio::time::timeout(Duration::from_secs(3),
        sqlx::query_scalar::<_, i64>(
            "select count(*) from unnest($1::text[]) required(signature) where to_regprocedure(required.signature) is null"
        )
        .bind(expected)
        .fetch_one(pool)
    ).await;
    matches!(result, Ok(Ok(0)))
}
