use axum::{
    Json, Router,
    body::to_bytes,
    extract::{
        Request,
        ws::{Message, WebSocketUpgrade},
    },
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use emiguard_backend::{
    config::Config,
    database,
    http::{AppState, router},
};
use futures_util::{SinkExt, StreamExt};
use serde_json::{Value, json};
use sqlx::postgres::{PgConnectOptions, PgPoolOptions};
use std::{str::FromStr, time::Duration};
use url::Url;

async fn fixture_upstream(req: Request) -> Response {
    let (parts, body) = req.into_parts();
    if parts.uri.path() == "/auth/v1/redirect" {
        return (
            StatusCode::TEMPORARY_REDIRECT,
            [(header::LOCATION, "https://example.invalid/")],
        )
            .into_response();
    }
    if parts.uri.path().starts_with("/rest/v1/rpc/")
        && parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|v| v.to_str().ok())
            != Some("Bearer fixture-staff")
    {
        return (StatusCode::FORBIDDEN, Json(json!({"code":"42501"}))).into_response();
    }
    let body = to_bytes(body, 64 * 1024).await.unwrap();
    let parsed = serde_json::from_slice::<Value>(&body).unwrap_or(Value::Null);
    Json(json!({
        "path":parts.uri.path(), "query":parts.uri.query(), "method":parts.method.to_string(),
        "authorization_preserved":parts.headers.get(header::AUTHORIZATION).and_then(|v|v.to_str().ok())==Some("Bearer fixture-staff"),
        "spoof_header_forwarded":parts.headers.contains_key("x-forwarded-user"),
        "payload":parsed
    })).into_response()
}

async fn echo_socket(ws: WebSocketUpgrade) -> Response {
    ws.on_upgrade(|socket| async move {
        let (mut tx, mut rx) = socket.split();
        while let Some(Ok(message)) = rx.next().await {
            let Message::Text(text) = message else {
                continue;
            };
            if tx.send(Message::Text(text)).await.is_err() {
                break;
            }
        }
    })
}

async fn serve(app: Router) -> String {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, app).await.unwrap();
    });
    format!("http://{addr}")
}

async fn fixture_gateway() -> String {
    let provider = serve(
        Router::new()
            .route("/realtime/v1/websocket", get(echo_socket))
            .fallback(fixture_upstream),
    )
    .await;
    let options =
        PgConnectOptions::from_str("postgres://fixture:fixture@127.0.0.1:5432/fixture").unwrap();
    let pool = PgPoolOptions::new().connect_lazy_with(options.clone());
    let state = AppState::new(
        Config {
            bind: "127.0.0.1:0".parse().unwrap(),
            upstream: Url::parse(&provider).unwrap(),
            database: options,
            allowed_origins: vec!["https://workspace.example.test".parse().unwrap()],
            max_db_connections: 2,
            http_capacity: 8,
            upload_capacity: 2,
            websocket_capacity: 4,
            api_body_limit: 1024,
            upload_body_limit: 8192,
            upstream_timeout: Duration::from_secs(10),
            native: None,
            production: false,
        },
        pool,
    )
    .unwrap();
    serve(router(state)).await
}

fn client() -> reqwest::Client {
    reqwest::Client::builder()
        .no_proxy()
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .unwrap()
}

#[tokio::test]
async fn existing_contracts_are_preserved_and_spoofed_identity_removed() {
    let base = fixture_gateway().await;
    let response = client()
        .post(format!("{base}/rest/v1/rpc/retail_snapshot?select=data"))
        .header("Authorization", "Bearer fixture-staff")
        .header("apikey", "sb_publishable_fixture")
        .header("x-forwarded-user", "spoofed")
        .json(&json!({"p_shop":"example"}))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = response.json::<Value>().await.unwrap();
    assert_eq!(body["path"], "/rest/v1/rpc/retail_snapshot");
    assert_eq!(body["query"], "select=data");
    assert_eq!(body["payload"], json!({"p_shop":"example"}));
    assert_eq!(body["authorization_preserved"], true);
    assert_eq!(body["spoof_header_forwarded"], false);

    for path in [
        "/auth/v1/settings",
        "/storage/v1/object/private/demo.pdf",
        "/functions/v1/integration-health",
    ] {
        let response = client().get(format!("{base}{path}")).send().await.unwrap();
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(response.json::<Value>().await.unwrap()["path"], path);
    }
    let response = client()
        .get(format!("{base}/rest/v1/rpc/retail_snapshot"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert_eq!(response.json::<Value>().await.unwrap()["code"], "42501");
}

#[tokio::test]
async fn typed_cash_keeps_exact_integer_paise_and_never_bypasses_upstream_auth() {
    let base = fixture_gateway().await;
    let shop = "10000000-0000-4000-8000-000000000001";
    let loan = "10000000-0000-4000-8000-000000000002";
    let endpoint = format!("{base}/api/v1/workspaces/{shop}/payments/cash");
    let payment = json!({"loan":loan,"amount_paise":12345,"reference":"TEST-REF-1"});
    let unauthorized = client()
        .post(&endpoint)
        .json(&payment)
        .send()
        .await
        .unwrap();
    assert_eq!(unauthorized.status(), StatusCode::UNAUTHORIZED);
    let wrong = client()
        .post(&endpoint)
        .header("Authorization", "Bearer fixture-nonstaff")
        .json(&payment)
        .send()
        .await
        .unwrap();
    assert_eq!(wrong.status(), StatusCode::FORBIDDEN);
    let invalid = client()
        .post(&endpoint)
        .header("Authorization", "Bearer fixture-staff")
        .json(&json!({"loan":loan,"amount_paise":0,"reference":"TEST-REF-1"}))
        .send()
        .await
        .unwrap();
    assert_eq!(invalid.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let response = client()
        .post(&endpoint)
        .header("Authorization", "Bearer fixture-staff")
        .json(&payment)
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::OK);
    let body = response.json::<Value>().await.unwrap();
    assert_eq!(body["path"], "/rest/v1/rpc/post_cash");
    assert_eq!(
        body["payload"],
        json!({"p_shop":shop,"p_loan":loan,"p_amount":12345,"p_ref":"TEST-REF-1"})
    );
}

#[tokio::test]
async fn origin_limits_and_no_redirects() {
    let base = fixture_gateway().await;
    let response = client()
        .get(format!("{base}/auth/v1/redirect"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::TEMPORARY_REDIRECT);
    let response = client()
        .get(format!("{base}/auth/v1/settings"))
        .header("origin", "https://evil.invalid")
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    let response = client()
        .post(format!("{base}/rest/v1/rpc/test"))
        .body(vec![b'a'; 2048])
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::PAYLOAD_TOO_LARGE);
    let response = client()
        .get(format!("{base}/auth/v1/settings"))
        .header("apikey", "sb_secret_fixture")
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
    let response = client()
        .get(format!("{base}/unknown"))
        .send()
        .await
        .unwrap();
    assert_eq!(response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn realtime_tunnels_existing_websocket_frames() {
    let base = fixture_gateway().await.replace("http://", "ws://");
    let (mut stream, _) = tokio_tungstenite::connect_async(format!(
        "{base}/realtime/v1/websocket?vsn=1.0.0&apikey=sb_publishable_fixture"
    ))
    .await
    .unwrap();
    let message = tokio_tungstenite::tungstenite::Message::Text("fixture-heartbeat".into());
    stream.send(message.clone()).await.unwrap();
    let echoed = tokio::time::timeout(Duration::from_secs(5), stream.next())
        .await
        .unwrap()
        .unwrap()
        .unwrap();
    assert_eq!(echoed, message);
}

// CI provisions a throwaway real PostgreSQL instance. None of these fixture
// functions are production migrations or business logic.
#[tokio::test]
async fn real_postgres_readiness_recognizes_missing_and_present_contracts() {
    let Some(url) = std::env::var("EMI_TEST_DATABASE_URL").ok() else {
        return;
    };
    let parsed = Url::parse(&url).unwrap();
    assert!(matches!(parsed.host_str(), Some("127.0.0.1" | "localhost")));
    assert_eq!(parsed.path(), "/emi_contract_test");
    let options = PgConnectOptions::from_str(&url)
        .unwrap()
        .ssl_mode(sqlx::postgres::PgSslMode::Disable);
    let pool = database::pool(options, 2).await.unwrap();
    assert!(!database::ready(&pool).await);
    for ddl in [
        "create function public.retail_snapshot(uuid) returns jsonb language sql as 'select ''{}''::jsonb'",
        "create function public.post_cash(uuid,uuid,bigint,text) returns uuid language sql as 'select null::uuid'",
        "create function public.device_report_capabilities_by_token(uuid,text,jsonb) returns jsonb language sql as 'select ''{}''::jsonb'",
        "create function public.corporate_effective_policy_by_token(uuid,text) returns jsonb language sql as 'select ''{}''::jsonb'",
        "create function public.corporate_enterprise_recovery_by_token(uuid,text) returns jsonb language sql as 'select ''{}''::jsonb'",
    ] {
        sqlx::query(ddl).execute(&pool).await.unwrap();
    }
    // The new review contract needs a distinct authenticated status RPC and an
    // RLS-protected typed capability projection, not merely the legacy functions.
    assert!(!database::ready(&pool).await);
    for ddl in [
        "do $$ begin if not exists(select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; if not exists(select from pg_roles where rolname='anon') then create role anon nologin; end if; end $$",
        "create function public.corporate_enterprise_recovery_status(uuid,uuid) returns jsonb language sql as 'select ''{}''::jsonb'",
        "revoke all on function public.corporate_enterprise_recovery_status(uuid,uuid) from public,anon",
        "grant execute on function public.corporate_enterprise_recovery_status(uuid,uuid) to authenticated",
        "create table public.device_capabilities(shop uuid, loan uuid, verified_at timestamptz, device_owner_active boolean, lock_task_permitted boolean, wipe_supported boolean, ring_notifications_enabled boolean, ring_alarm_channel_ready boolean, location_permission_granted boolean, location_gps_enabled boolean, location_network_enabled boolean, fcm_token_registered boolean, background_sync_ready boolean, battery_optimization_exempt boolean)",
    ] {
        sqlx::query(ddl).execute(&pool).await.unwrap();
    }
    // Missing column and disabled RLS each prevent readiness.
    assert!(!database::ready(&pool).await);
    sqlx::query("alter table public.device_capabilities add column amapi_linked boolean")
        .execute(&pool).await.unwrap();
    sqlx::query("grant select(shop,loan,verified_at,device_owner_active,lock_task_permitted,wipe_supported,ring_notifications_enabled,ring_alarm_channel_ready,location_permission_granted,location_gps_enabled,location_network_enabled,fcm_token_registered,background_sync_ready,battery_optimization_exempt,amapi_linked) on public.device_capabilities to authenticated")
        .execute(&pool).await.unwrap();
    assert!(!database::ready(&pool).await);
    sqlx::query("alter table public.device_capabilities enable row level security")
        .execute(&pool).await.unwrap();
    assert!(database::ready(&pool).await);

    for (remove, restore) in [
        ("revoke select(verified_at) on public.device_capabilities from authenticated",
         "grant select(verified_at) on public.device_capabilities to authenticated"),
        ("grant select(device_owner_active) on public.device_capabilities to anon",
         "revoke select(device_owner_active) on public.device_capabilities from anon"),
        ("alter table public.device_capabilities alter column verified_at type text",
         "alter table public.device_capabilities alter column verified_at type timestamptz using verified_at::timestamptz"),
        ("grant execute on function public.corporate_enterprise_recovery_status(uuid,uuid) to anon",
         "revoke execute on function public.corporate_enterprise_recovery_status(uuid,uuid) from anon"),
    ] {
        sqlx::query(remove).execute(&pool).await.unwrap();
        assert!(!database::ready(&pool).await);
        sqlx::query(restore).execute(&pool).await.unwrap();
        assert!(database::ready(&pool).await);
    }
    sqlx::query("create role rust_readiness_fixture login noinherit nosuperuser nobypassrls password 'fixture_readiness_only'")
        .execute(&pool).await.unwrap();
    let ready_options = PgConnectOptions::from_str(&url)
        .unwrap()
        .username("rust_readiness_fixture")
        .password("fixture_readiness_only")
        .ssl_mode(sqlx::postgres::PgSslMode::Disable);
    let ready_pool = database::pool(ready_options, 1).await.unwrap();
    assert!(database::readiness_role_safe(&ready_pool).await);
    // No SELECT grant on business data, but metadata validation still works.
    let denied = sqlx::query_scalar::<_, bool>(
        "select has_column_privilege(current_user,'public.device_capabilities','shop','SELECT')",
    )
    .fetch_one(&ready_pool).await.unwrap();
    assert!(!denied);
    assert!(database::ready(&ready_pool).await);
    ready_pool.close().await;
    pool.close().await;
}
