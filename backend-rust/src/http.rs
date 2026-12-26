use crate::{config::Config, database, operations, providers::Provider, realtime};
use axum::{
    Json, Router,
    body::{Body, to_bytes},
    extract::{Path, Request, State},
    http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, Uri, header},
    response::{IntoResponse, Response},
    routing::{any, get, post},
};
use futures_util::StreamExt;
use reqwest::{Client, redirect::Policy};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::PgPool;
use std::{sync::Arc, time::Duration};
use tokio::sync::{OwnedSemaphorePermit, Semaphore};
use tower_http::cors::{AllowOrigin, Any, CorsLayer};
use url::Url;
use uuid::Uuid;

#[derive(Clone)]
pub struct AppState {
    pub(crate) upstream: Url,
    pub(crate) client: Client,
    pub(crate) pool: PgPool,
    pub(crate) allowed_origins: Vec<HeaderValue>,
    pub(crate) http_slots: Arc<Semaphore>,
    pub(crate) upload_slots: Arc<Semaphore>,
    pub(crate) websocket_slots: Arc<Semaphore>,
    api_body_limit: usize,
    upload_body_limit: usize,
    native: Option<crate::domain::NativeDomain>,
}

impl AppState {
    pub fn new(config: Config, pool: PgPool) -> Result<Self, reqwest::Error> {
        let client = Client::builder()
            .redirect(Policy::none())
            .no_proxy()
            .connect_timeout(Duration::from_secs(5))
            .timeout(config.upstream_timeout)
            .pool_max_idle_per_host(32)
            .build()?;
        Ok(Self {
            upstream: config.upstream,
            client,
            pool,
            allowed_origins: config.allowed_origins,
            http_slots: Arc::new(Semaphore::new(config.http_capacity)),
            upload_slots: Arc::new(Semaphore::new(config.upload_capacity)),
            websocket_slots: Arc::new(Semaphore::new(config.websocket_capacity)),
            api_body_limit: config.api_body_limit,
            upload_body_limit: config.upload_body_limit,
            native: None,
        })
    }

    pub fn with_native(mut self, native: Option<crate::domain::NativeDomain>) -> Self {
        self.native = native;
        self
    }
}

pub fn router(state: AppState) -> Router {
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(state.allowed_origins.clone()))
        .allow_methods([
            Method::GET,
            Method::HEAD,
            Method::POST,
            Method::PUT,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers(Any)
        .expose_headers([
            header::CONTENT_RANGE,
            header::ETAG,
            header::LOCATION,
            header::RETRY_AFTER,
            HeaderName::from_static("preference-applied"),
            HeaderName::from_static("range-unit"),
        ]);
    Router::new()
        .route("/healthz", get(health))
        .route("/readyz", get(readiness))
        // Typed Rust domain endpoints. The existing PostgreSQL RPCs remain the
        // authoritative transactional/security boundary; no client supplied SQL.
        .route("/api/v1/workspaces/{shop}/snapshot", get(snapshot))
        .route(
            "/api/v1/workspaces/{shop}/payments/cash",
            post(cash_payment),
        )
        .route("/api/v1/workspaces/{shop}/customers", post(create_customer))
        .route(
            "/api/v1/workspaces/{shop}/inventory/devices",
            post(create_inventory_device),
        )
        .route("/api/v1/workspaces/{shop}/cases", post(open_case))
        .route(
            "/api/v1/workspaces/{shop}/cases/{case_id}/resolve",
            post(resolve_case),
        )
        .route("/api/v1/rpc/{name}", post(native_rpc))
        .route("/api/v1/data/{table}/query", post(native_table_query))
        .route("/api/v1/{domain}/rpc/{name}", post(native_domain_rpc))
        .route("/rest/v1/rpc/{name}", any(legacy_rpc))
        .route("/realtime/v1/websocket", get(realtime::websocket))
        .fallback(bridge)
        .layer(cors)
        .with_state(state)
}

async fn health() -> Json<Value> {
    Json(json!({"status":"ok","service":"emiguard-backend","version":env!("CARGO_PKG_VERSION")}))
}

async fn readiness(State(state): State<AppState>) -> Response {
    if database::ready(&state.pool).await {
        Json(json!({"status":"ready","schema":"verified"})).into_response()
    } else {
        error(
            StatusCode::SERVICE_UNAVAILABLE,
            "database_or_schema_not_ready",
        )
    }
}

pub(crate) fn error(status: StatusCode, code: &'static str) -> Response {
    (status, Json(json!({"error":code}))).into_response()
}

pub(crate) fn origin_allowed(state: &AppState, headers: &HeaderMap) -> bool {
    match headers.get(header::ORIGIN) {
        Some(origin) => state
            .allowed_origins
            .iter()
            .any(|allowed| allowed == origin),
        None => true, // native clients and authenticated server integrations
    }
}

fn namespace(path: &str) -> Option<&'static str> {
    Provider::for_path(path).map(Provider::prefix)
}

/// Construct from an operator-configured origin and validated relative request URI.
/// Never accept an upstream host, absolute URL, redirect, or URL credentials from the caller.
pub(crate) fn upstream_target(origin: &Url, uri: &Uri) -> Option<Url> {
    if uri.scheme().is_some() || uri.authority().is_some() {
        return None;
    }
    let path = uri.path();
    let prefix = namespace(path)?;
    let lowercase = path.to_ascii_lowercase();
    if path.contains('\\')
        || lowercase.contains("%5c")
        || lowercase.contains("%2e")
        || path
            .split('/')
            .any(|segment| segment == "." || segment == "..")
    {
        return None;
    }
    let relative = uri.path_and_query()?.as_str();
    let target = Url::parse(&format!(
        "{}{}",
        origin.as_str().trim_end_matches('/'),
        relative
    ))
    .ok()?;
    if target.origin() != origin.origin() || namespace(target.path()) != Some(prefix) {
        return None;
    }
    Some(target)
}

// Do not copy Hop-by-Hop, Host, cookies, forwarded identity or arbitrary
// connection headers. Auth, payment signature and existing RPC headers pass unchanged.
const REQUEST_HEADERS: &[&str] = &[
    "authorization",
    "apikey",
    "content-type",
    "content-encoding",
    "accept",
    "accept-profile",
    "content-profile",
    "prefer",
    "range",
    "range-unit",
    "if-match",
    "if-none-match",
    "if-modified-since",
    "if-unmodified-since",
    "user-agent",
    "x-client-info",
    "x-upsert",
    "cache-control",
    "content-range",
    "content-disposition",
    "origin",
    "x-razorpay-signature",
    "x-razorpay-event-id",
    "x-dispatch-secret",
    "x-region",
    "x-retry-count",
];
const RESPONSE_HEADERS: &[&str] = &[
    "content-type",
    "content-encoding",
    "content-disposition",
    "content-range",
    "accept-ranges",
    "etag",
    "last-modified",
    "cache-control",
    "expires",
    "location",
    "retry-after",
    "preference-applied",
    "www-authenticate",
    "range-unit",
    "vary",
];

pub(crate) fn credentials_allowed(headers: &HeaderMap) -> bool {
    for name in ["authorization", "apikey"] {
        if headers.get_all(name).iter().count() > 1 {
            return false;
        }
        if let Some(value) = headers.get(name) {
            let Ok(value) = value.to_str() else {
                return false;
            };
            if value.to_ascii_lowercase().contains("sb_secret_") {
                return false;
            }
        }
    }
    true
}

fn request_headers(headers: &HeaderMap) -> HeaderMap {
    let mut out = HeaderMap::new();
    for key in REQUEST_HEADERS {
        for value in headers.get_all(*key) {
            out.append(HeaderName::from_static(key), value.clone());
        }
    }
    out
}

fn permitted_method(method: &Method) -> bool {
    matches!(
        method.as_str(),
        "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS"
    )
}

fn capacity(state: &AppState, path: &str) -> Option<OwnedSemaphorePermit> {
    let slots = if namespace(path) == Some("/storage/v1") {
        state.upload_slots.clone()
    } else {
        state.http_slots.clone()
    };
    slots.try_acquire_owned().ok()
}

async fn bridge(State(state): State<AppState>, request: Request) -> Response {
    let (parts, body) = request.into_parts();
    if !origin_allowed(&state, &parts.headers) {
        return error(StatusCode::FORBIDDEN, "origin_not_allowed");
    }
    if !credentials_allowed(&parts.headers) {
        return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
    }
    if !permitted_method(&parts.method) {
        return error(StatusCode::METHOD_NOT_ALLOWED, "method_not_allowed");
    }
    let Some(target) = upstream_target(&state.upstream, &parts.uri) else {
        return error(StatusCode::NOT_FOUND, "route_not_found");
    };
    let permit = match capacity(&state, parts.uri.path()) {
        Some(permit) => permit,
        None => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
    };
    let limit = if namespace(parts.uri.path()) == Some("/storage/v1") {
        state.upload_body_limit
    } else {
        state.api_body_limit
    };
    if parts
        .headers
        .get(header::CONTENT_LENGTH)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse::<usize>().ok())
        .is_some_and(|size| size > limit)
    {
        return error(StatusCode::PAYLOAD_TOO_LARGE, "payload_too_large");
    }
    let body = match to_bytes(body, limit).await {
        Ok(body) => body,
        Err(_) => {
            return error(
                StatusCode::PAYLOAD_TOO_LARGE,
                "payload_too_large_or_incomplete",
            );
        }
    };
    match state
        .client
        .request(parts.method, target)
        .headers(request_headers(&parts.headers))
        .body(body)
        .send()
        .await
    {
        Ok(r) => relay_response(r, permit),
        Err(_) => error(StatusCode::BAD_GATEWAY, "upstream_unavailable"),
    }
}

fn relay_response(upstream: reqwest::Response, permit: OwnedSemaphorePermit) -> Response {
    let status = upstream.status();
    let mut builder = Response::builder().status(status);
    if let Some(headers) = builder.headers_mut() {
        for key in RESPONSE_HEADERS {
            for value in upstream.headers().get_all(*key) {
                headers.append(HeaderName::from_static(key), value.clone());
            }
        }
    }
    // Hold load-shedding capacity until the response finishes streaming or is dropped.
    let stream = upstream.bytes_stream().map(move |chunk| {
        let _keep = &permit;
        chunk
    });
    builder
        .body(Body::from_stream(stream))
        .unwrap_or_else(|_| error(StatusCode::BAD_GATEWAY, "upstream_response_invalid"))
}

async fn rpc(state: &AppState, headers: HeaderMap, name: &str, body: Value) -> Response {
    if !origin_allowed(state, &headers) {
        return error(StatusCode::FORBIDDEN, "origin_not_allowed");
    }
    if !credentials_allowed(&headers) {
        return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
    }
    if !headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|value| value.starts_with("Bearer ") && value.len() > 7)
    {
        return error(StatusCode::UNAUTHORIZED, "authorization_required");
    }
    let Ok(uri) = format!("/rest/v1/rpc/{name}").parse::<Uri>() else {
        return error(StatusCode::INTERNAL_SERVER_ERROR, "route_invalid");
    };
    let Some(target) = upstream_target(&state.upstream, &uri) else {
        return error(StatusCode::INTERNAL_SERVER_ERROR, "route_invalid");
    };
    let permit = match capacity(state, uri.path()) {
        Some(permit) => permit,
        None => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
    };
    let mut forwarded = request_headers(&headers);
    forwarded.remove(header::CONTENT_ENCODING);
    forwarded.remove(header::CONTENT_TYPE);
    // RPC permissions, MFA, tenant isolation, exact paise and idempotency are
    // enforced by the existing PostgreSQL function under the caller's token.
    match state
        .client
        .post(target)
        .headers(forwarded)
        .json(&body)
        .send()
        .await
    {
        Ok(r) => relay_response(r, permit),
        Err(_) => error(StatusCode::BAD_GATEWAY, "upstream_unavailable"),
    }
}

fn native_token(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::AUTHORIZATION)?
        .to_str()
        .ok()?
        .strip_prefix("Bearer ")
        .filter(|value| !value.is_empty())
}
fn native_response(result: Result<Value, crate::domain::DomainError>) -> Response {
    match result {
        Ok(value) => Json(value).into_response(),
        Err(crate::domain::DomainError::Unauthorized) => {
            error(StatusCode::UNAUTHORIZED, "authorization_required")
        }
        Err(crate::domain::DomainError::Plan(plan)) => rpc_plan_error(plan, false),
        Err(crate::domain::DomainError::Database(sqlx::Error::RowNotFound)) => {
            error(StatusCode::NOT_FOUND, "record_unavailable")
        }
        Err(crate::domain::DomainError::Database(err)) => {
            let code = err.as_database_error().and_then(|e| e.code());
            match code.as_deref() {
                Some("42501") => error(StatusCode::FORBIDDEN, "forbidden"),
                Some("23505") => error(StatusCode::CONFLICT, "conflict"),
                Some("22023" | "23514") => {
                    error(StatusCode::UNPROCESSABLE_ENTITY, "validation_failed")
                }
                Some("57014" | "55P03") => error(StatusCode::SERVICE_UNAVAILABLE, "database_busy"),
                _ => error(StatusCode::INTERNAL_SERVER_ERROR, "database_request_failed"),
            }
        }
        Err(crate::domain::DomainError::Unavailable) => {
            error(StatusCode::SERVICE_UNAVAILABLE, "database_unavailable")
        }
    }
}

async fn snapshot(
    State(state): State<AppState>,
    Path(shop): Path<Uuid>,
    headers: HeaderMap,
) -> Response {
    if let Some(native) = &state.native {
        if !origin_allowed(&state, &headers) {
            return error(StatusCode::FORBIDDEN, "origin_not_allowed");
        }
        if !credentials_allowed(&headers) {
            return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
        }
        let Some(token) = native_token(&headers) else {
            return error(StatusCode::UNAUTHORIZED, "authorization_required");
        };
        let _permit = match state.http_slots.clone().try_acquire_owned() {
            Ok(permit) => permit,
            Err(_) => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
        };
        return native_response(native.snapshot(token, shop).await);
    }
    rpc(&state, headers, "retail_snapshot", json!({"p_shop":shop})).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct CashPayment {
    loan: Uuid,
    amount_paise: i64,
    reference: String,
}

async fn cash_payment(
    State(state): State<AppState>,
    Path(shop): Path<Uuid>,
    headers: HeaderMap,
    Json(payment): Json<CashPayment>,
) -> Response {
    let reference = payment.reference.trim();
    if payment.amount_paise <= 0 || reference.is_empty() || reference.chars().count() > 100 {
        return error(StatusCode::UNPROCESSABLE_ENTITY, "invalid_payment");
    }
    if let Some(native) = &state.native {
        if !origin_allowed(&state, &headers) {
            return error(StatusCode::FORBIDDEN, "origin_not_allowed");
        }
        if !credentials_allowed(&headers) {
            return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
        }
        let Some(token) = native_token(&headers) else {
            return error(StatusCode::UNAUTHORIZED, "authorization_required");
        };
        let _permit = match state.http_slots.clone().try_acquire_owned() {
            Ok(permit) => permit,
            Err(_) => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
        };
        return native_response(
            native
                .post_cash(token, shop, payment.loan, payment.amount_paise, reference)
                .await,
        );
    }
    rpc(
        &state,
        headers,
        "post_cash",
        json!({
            "p_shop":shop,"p_loan":payment.loan,"p_amount":payment.amount_paise,"p_ref":reference
        }),
    )
    .await
}

fn rpc_plan_error(plan: crate::rpc_catalog::PlanError, legacy: bool) -> Response {
    use crate::rpc_catalog::PlanError;
    let (status, code, message) = match plan {
        PlanError::NotFound => (StatusCode::NOT_FOUND, "PGRST202", "RPC not found"),
        PlanError::Forbidden => (StatusCode::FORBIDDEN, "42501", "Permission denied"),
        PlanError::InvalidArguments => (StatusCode::BAD_REQUEST, "22023", "Invalid RPC arguments"),
        PlanError::Unsupported => (
            StatusCode::NOT_IMPLEMENTED,
            "0A000",
            "RPC shape unsupported",
        ),
        PlanError::Ambiguous => (
            StatusCode::BAD_REQUEST,
            "PGRST203",
            "Ambiguous RPC arguments",
        ),
    };
    if legacy {
        (
            status,
            Json(json!({"code":code,"message":message,"details":null,"hint":null})),
        )
            .into_response()
    } else {
        (status, Json(json!({"error":code,"message":message}))).into_response()
    }
}

async fn invoke_native_rpc(
    state: &AppState,
    domain: Option<&str>,
    name: &str,
    headers: &HeaderMap,
    input: Value,
    legacy: bool,
) -> Response {
    let Some(native) = &state.native else {
        return error(
            StatusCode::SERVICE_UNAVAILABLE,
            "native_postgres_not_configured",
        );
    };
    if !origin_allowed(state, headers) {
        return error(StatusCode::FORBIDDEN, "origin_not_allowed");
    }
    if !credentials_allowed(headers) {
        return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
    }
    let api_key = headers.get("apikey").and_then(|v| v.to_str().ok());
    let bearer = native_token(headers);
    if headers.contains_key(header::AUTHORIZATION) && bearer.is_none() {
        return error(StatusCode::UNAUTHORIZED, "authorization_required");
    }
    let _permit = match state.http_slots.clone().try_acquire_owned() {
        Ok(permit) => permit,
        Err(_) => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
    };
    match crate::modules::dispatch(
        native,
        domain,
        name,
        crate::modules::RpcCredentials { api_key, bearer },
        input,
    )
    .await
    {
        Ok(output) => {
            if legacy && output.returns_void {
                StatusCode::NO_CONTENT.into_response()
            } else {
                Json(output.value).into_response()
            }
        }
        Err(crate::domain::DomainError::Plan(plan)) => rpc_plan_error(plan, legacy),
        Err(crate::domain::DomainError::Database(err)) if legacy => {
            // Preserve SQLSTATE for client classification, without leaking raw SQL,
            // identities, lease tokens, account IDs or database error text.
            let code = err
                .as_database_error()
                .and_then(|e| e.code())
                .map(|c| c.into_owned())
                .unwrap_or_else(|| "XX000".into());
            let (status, message) = match code.as_str() {
                "42501" => (StatusCode::FORBIDDEN, "Permission denied"),
                "23505" | "23503" => (StatusCode::CONFLICT, "Conflicting record"),
                "22023" | "23514" | "22P02" => (StatusCode::BAD_REQUEST, "Invalid RPC arguments"),
                "57014" | "55P03" => (StatusCode::SERVICE_UNAVAILABLE, "Database busy"),
                _ => (StatusCode::INTERNAL_SERVER_ERROR, "Database request failed"),
            };
            (
                status,
                Json(json!({"code":code,"message":message,"details":null,"hint":null})),
            )
                .into_response()
        }
        Err(err) => native_response(Err(err)),
    }
}
async fn mutation(
    state: &AppState,
    shop: Uuid,
    headers: &HeaderMap,
    action: operations::Mutation,
) -> Response {
    let Some(native) = &state.native else {
        return error(
            StatusCode::SERVICE_UNAVAILABLE,
            "native_postgres_not_configured",
        );
    };
    if !origin_allowed(state, headers) {
        return error(StatusCode::FORBIDDEN, "origin_not_allowed");
    }
    if !credentials_allowed(headers) {
        return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
    }
    let Some(token) = native_token(headers) else {
        return error(StatusCode::UNAUTHORIZED, "authorization_required");
    };
    if !action.valid() {
        return error(StatusCode::UNPROCESSABLE_ENTITY, "invalid_input");
    }
    let _permit = match state.http_slots.clone().try_acquire_owned() {
        Ok(permit) => permit,
        Err(_) => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
    };
    native_response(native.mutate(token, shop, action).await)
}
async fn create_customer(
    State(state): State<AppState>,
    Path(shop): Path<Uuid>,
    headers: HeaderMap,
    Json(input): Json<operations::CreateCustomer>,
) -> Response {
    mutation(
        &state,
        shop,
        &headers,
        operations::Mutation::Customer(input),
    )
    .await
}
async fn create_inventory_device(
    State(state): State<AppState>,
    Path(shop): Path<Uuid>,
    headers: HeaderMap,
    Json(input): Json<operations::CreateInventoryDevice>,
) -> Response {
    mutation(
        &state,
        shop,
        &headers,
        operations::Mutation::InventoryDevice(input),
    )
    .await
}
async fn open_case(
    State(state): State<AppState>,
    Path(shop): Path<Uuid>,
    headers: HeaderMap,
    Json(input): Json<operations::OpenCase>,
) -> Response {
    mutation(
        &state,
        shop,
        &headers,
        operations::Mutation::OpenCase(input),
    )
    .await
}
async fn resolve_case(
    State(state): State<AppState>,
    Path((shop, case_id)): Path<(Uuid, Uuid)>,
    headers: HeaderMap,
    Json(input): Json<operations::ResolveCase>,
) -> Response {
    mutation(
        &state,
        shop,
        &headers,
        operations::Mutation::ResolveCase(case_id, input),
    )
    .await
}
async fn native_table_query(
    State(state): State<AppState>,
    Path(table): Path<String>,
    headers: HeaderMap,
    Json(query): Json<crate::table_catalog::QueryRequest>,
) -> Response {
    let Some(native) = &state.native else {
        return error(
            StatusCode::SERVICE_UNAVAILABLE,
            "native_postgres_not_configured",
        );
    };
    if !origin_allowed(&state, &headers) {
        return error(StatusCode::FORBIDDEN, "origin_not_allowed");
    }
    if !credentials_allowed(&headers) {
        return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
    }
    let Some(token) = native_token(&headers) else {
        return error(StatusCode::UNAUTHORIZED, "authorization_required");
    };
    let api_key = headers.get("apikey").and_then(|v| v.to_str().ok());
    let _permit = match state.http_slots.clone().try_acquire_owned() {
        Ok(permit) => permit,
        Err(_) => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
    };
    native_response(native.query_table(&table, api_key, token, &query).await)
}
async fn native_rpc(
    State(state): State<AppState>,
    Path(name): Path<String>,
    headers: HeaderMap,
    Json(input): Json<Value>,
) -> Response {
    invoke_native_rpc(&state, None, &name, &headers, input, false).await
}
async fn native_domain_rpc(
    State(state): State<AppState>,
    Path((domain, name)): Path<(String, String)>,
    headers: HeaderMap,
    Json(input): Json<Value>,
) -> Response {
    invoke_native_rpc(&state, Some(&domain), &name, &headers, input, false).await
}
async fn legacy_rpc(
    State(state): State<AppState>,
    Path(name): Path<String>,
    request: Request,
) -> Response {
    if !state
        .native
        .as_ref()
        .is_some_and(|native| native.rpc_compat_enabled())
    {
        return bridge(State(state), request).await;
    }
    let (parts, body) = request.into_parts();
    // Opt-in compatibility interception supports plain JSON RPC POST only.
    // Never silently ignore PostgREST filters, range or representation semantics.
    if parts.method != Method::POST
        || parts.uri.query().is_some()
        || parts.headers.contains_key(header::RANGE)
        || parts.headers.contains_key("prefer")
        || parts.headers.contains_key("accept-profile")
        || parts.headers.contains_key("content-profile")
        || parts
            .headers
            .get(header::ACCEPT)
            .and_then(|v| v.to_str().ok())
            .is_some_and(|v| !matches!(v, "application/json" | "*/*"))
    {
        return error(
            StatusCode::NOT_IMPLEMENTED,
            "native_rpc_requires_plain_json_post",
        );
    }
    let bytes = match to_bytes(body, state.api_body_limit).await {
        Ok(bytes) => bytes,
        Err(_) => {
            return error(
                StatusCode::PAYLOAD_TOO_LARGE,
                "payload_too_large_or_incomplete",
            );
        }
    };
    let input = if bytes.is_empty() {
        json!({})
    } else {
        match serde_json::from_slice::<Value>(&bytes) {
            Ok(v) => v,
            Err(_) => return error(StatusCode::BAD_REQUEST, "invalid_json"),
        }
    };
    invoke_native_rpc(&state, None, &name, &parts.headers, input, true).await
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fixed_prefix_and_origin_only() {
        let origin = Url::parse("https://api.example.test/").unwrap();
        let uri = "/rest/v1/rpc/retail_snapshot?foo=bar".parse().unwrap();
        assert_eq!(
            upstream_target(&origin, &uri).unwrap().as_str(),
            "https://api.example.test/rest/v1/rpc/retail_snapshot?foo=bar"
        );
        for bad in [
            "https://attacker.test/rest/v1",
            "/rest/v10",
            "/rest/v1/../auth/v1",
            "/rest/v1/%2E%2E",
            "/private/v1",
            "/",
        ] {
            if let Ok(uri) = bad.parse() {
                assert!(upstream_target(&origin, &uri).is_none(), "{bad}");
            }
        }
        assert!(
            upstream_target(
                &origin,
                &"/storage/v1/object/private/file.pdf".parse().unwrap()
            )
            .is_some()
        );
    }
    #[test]
    fn credential_and_proxy_headers() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_static("Bearer test-public-token"),
        );
        headers.insert("apikey", HeaderValue::from_static("sb_publishable_test"));
        headers.insert("x-forwarded-user", HeaderValue::from_static("attacker"));
        headers.insert(header::HOST, HeaderValue::from_static("evil.test"));
        assert!(credentials_allowed(&headers));
        let forwarded = request_headers(&headers);
        assert!(forwarded.contains_key(header::AUTHORIZATION));
        assert!(!forwarded.contains_key("x-forwarded-user"));
        assert!(!forwarded.contains_key(header::HOST));
        headers.insert(
            "apikey",
            HeaderValue::from_static("sb_secret_not_a_public_key"),
        );
        assert!(!credentials_allowed(&headers));
    }
}
