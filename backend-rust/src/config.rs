use axum::http::HeaderValue;
use sqlx::postgres::{PgConnectOptions, PgSslMode};
use std::{env, net::SocketAddr, str::FromStr, time::Duration};
use url::Url;

/// Deliberately not Debug: this contains a PostgreSQL connection configuration.
pub struct Config {
    pub bind: SocketAddr,
    pub upstream: Url,
    pub database: PgConnectOptions,
    pub allowed_origins: Vec<HeaderValue>,
    pub max_db_connections: u32,
    pub http_capacity: usize,
    pub upload_capacity: usize,
    pub websocket_capacity: usize,
    pub api_body_limit: usize,
    pub upload_body_limit: usize,
    pub upstream_timeout: Duration,
    pub native: Option<crate::domain::NativeConfig>,
    pub production: bool,
}

fn loopback(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "::1" | "[::1]")
}

pub fn parse_origin(raw: &str, allow_local: bool) -> Result<Url, &'static str> {
    let url = Url::parse(raw).map_err(|_| "invalid HTTPS upstream origin")?;
    if url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
        || !(url.scheme() == "https"
            || (allow_local && url.scheme() == "http" && loopback(url.host_str().unwrap_or(""))))
    {
        return Err("upstream must be a fixed HTTPS origin");
    }
    if loopback(url.host_str().unwrap_or("")) && !allow_local {
        return Err("loopback forbidden in production");
    }
    Ok(url)
}

fn required(name: &str) -> Result<String, String> {
    env::var(name)
        .ok()
        .filter(|value| !value.trim().is_empty())
        .ok_or_else(|| format!("missing configuration: {name}"))
}

fn bounded(name: &str, default: usize, min: usize, max: usize) -> Result<usize, String> {
    let value = match env::var(name) {
        Ok(raw) => raw
            .parse::<usize>()
            .map_err(|_| format!("invalid {name}"))?,
        Err(_) => default,
    };
    if !(min..=max).contains(&value) {
        return Err(format!("{name} outside configured safety limits"));
    }
    Ok(value)
}

fn staging_host(host: &str) -> bool {
    ["zemqoiraiiuchmfukirf", "ci-fixture", "placeholder"]
        .iter()
        .any(|term| host.to_ascii_lowercase().contains(term))
}

impl Config {
    pub fn from_env() -> Result<Self, String> {
        let environment = env::var("EMI_ENV").unwrap_or_else(|_| "production".into());
        if !matches!(environment.as_str(), "production" | "development" | "test") {
            return Err("EMI_ENV must be production, development or test".into());
        }
        let production = environment == "production";
        let bind = env::var("EMI_BIND")
            .unwrap_or_else(|_| "127.0.0.1:8080".into())
            .parse()
            .map_err(|_| "invalid EMI_BIND")?;
        let upstream =
            parse_origin(&required("EMI_UPSTREAM_ORIGIN")?, !production).map_err(str::to_owned)?;
        let upstream_host = upstream.host_str().unwrap_or("");
        if production && staging_host(upstream_host) {
            return Err("production cannot point at staging or a fixture".into());
        }
        let db_raw = required("EMI_DATABASE_URL")?;
        let db_url = Url::parse(&db_raw).map_err(|_| "invalid PostgreSQL URL")?;
        let host = db_url.host_str().ok_or("PostgreSQL host required")?;
        if !matches!(db_url.scheme(), "postgres" | "postgresql") {
            return Err("database must be PostgreSQL".into());
        }
        if production
            && (loopback(host)
                || staging_host(host)
                || matches!(db_url.username(), "postgres" | "service_role" | ""))
        {
            return Err(
                "production requires a distinct database and least-privilege readiness role".into(),
            );
        }
        let mut database = PgConnectOptions::from_str(&db_raw)
            .map_err(|_| "invalid PostgreSQL connection options")?
            .ssl_mode(if !production && loopback(host) {
                PgSslMode::Disable
            } else {
                PgSslMode::VerifyFull
            });
        if let Ok(root_cert) = env::var("EMI_PG_SSL_ROOT_CERT") {
            database = database.ssl_root_cert(root_cert);
        }

        let origins = required("EMI_ALLOWED_WEB_ORIGINS")?;
        let allowed_origins = origins
            .split(',')
            .map(|origin| {
                let parsed = parse_origin(origin.trim(), !production).map_err(str::to_owned)?;
                HeaderValue::from_str(&parsed.origin().ascii_serialization())
                    .map_err(|_| "invalid CORS origin".into())
            })
            .collect::<Result<Vec<_>, String>>()?;
        if allowed_origins.is_empty() {
            return Err("at least one approved web origin is required".into());
        }
        let native = match env::var("EMI_DOMAIN_MODE")
            .unwrap_or_else(|_| "bridge".into())
            .as_str()
        {
            "bridge" => None,
            "postgres" => {
                let raw = required("EMI_APPLICATION_DATABASE_URL")?;
                let app_url = Url::parse(&raw).map_err(|_| "invalid application database URL")?;
                let app_host = app_url
                    .host_str()
                    .ok_or("application database host required")?;
                if !matches!(app_url.scheme(), "postgres" | "postgresql")
                    || app_url.username() == db_url.username()
                    || matches!(
                        app_url.username(),
                        "postgres" | "service_role" | "authenticated" | ""
                    )
                    || (production && (loopback(app_host) || staging_host(app_host)))
                    || app_host != host
                    || app_url.port_or_known_default() != db_url.port_or_known_default()
                    || app_url.path() != db_url.path()
                {
                    return Err("native API requires the same PostgreSQL database and a distinct authenticator login".into());
                }
                let mut options = PgConnectOptions::from_str(&raw)
                    .map_err(|_| "invalid application PostgreSQL options")?
                    .ssl_mode(if !production && loopback(app_host) {
                        PgSslMode::Disable
                    } else {
                        PgSslMode::VerifyFull
                    });
                if let Ok(root_cert) = env::var("EMI_PG_SSL_ROOT_CERT") {
                    options = options.ssl_root_cert(root_cert);
                }
                let key_file = required("EMI_AUTH_JWKS_FILE")?;
                let key_bytes = std::fs::read(key_file).map_err(|_| "public JWKS unavailable")?;
                if key_bytes.len() > 65536 {
                    return Err("public JWKS too large".into());
                }
                let jwks = serde_json::from_slice(&key_bytes).map_err(|_| "public JWKS invalid")?;
                let native_public_key = required("EMI_NATIVE_PUBLIC_KEY")?;
                if !native_public_key.starts_with("sb_publishable_")
                    || !native_public_key
                        .chars()
                        .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
                {
                    return Err("native RPC requires a public client key".into());
                }
                let native_rpc_compat = match env::var("EMI_RPC_MODE")
                    .unwrap_or_else(|_| "bridge".into())
                    .as_str()
                {
                    "bridge" => false,
                    "native" => true,
                    _ => return Err("EMI_RPC_MODE must be bridge or native".into()),
                };
                Some(crate::domain::NativeConfig {
                    database: options,
                    jwks,
                    issuer: required("EMI_AUTH_ISSUER")?,
                    audience: required("EMI_AUTH_AUDIENCE")?,
                    native_public_key,
                    native_rpc_compat,
                })
            }
            _ => return Err("EMI_DOMAIN_MODE must be bridge or postgres".into()),
        };
        Ok(Self {
            bind,
            upstream,
            database,
            allowed_origins,
            max_db_connections: bounded("EMI_DB_POOL_SIZE", 8, 1, 32)? as u32,
            http_capacity: bounded("EMI_HTTP_CONCURRENCY", 128, 1, 512)?,
            upload_capacity: bounded("EMI_UPLOAD_CONCURRENCY", 8, 1, 32)?,
            websocket_capacity: bounded("EMI_WS_CONCURRENCY", 512, 1, 8192)?,
            api_body_limit: bounded("EMI_API_BODY_BYTES", 2 * 1024 * 1024, 1024, 8 * 1024 * 1024)?,
            upload_body_limit: bounded(
                "EMI_UPLOAD_BODY_BYTES",
                16 * 1024 * 1024,
                1024,
                32 * 1024 * 1024,
            )?,
            upstream_timeout: Duration::from_secs(
                bounded("EMI_UPSTREAM_TIMEOUT_SEC", 60, 5, 180)? as u64
            ),
            native,
            production,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn upstream_never_accepts_credentials_or_non_origin() {
        for invalid in [
            "https://user:secret@example.com",
            "https://example.com/path",
            "https://example.com?token=x",
            "https://example.com/#x",
            "http://example.com",
            "file:///tmp/file",
            "https://localhost",
            "http://127.0.0.1:8081",
        ] {
            assert!(parse_origin(invalid, false).is_err(), "{invalid}");
        }
        assert!(parse_origin("https://api.example.com", false).is_ok());
        assert!(parse_origin("http://127.0.0.1:8081", true).is_ok());
        assert!(parse_origin("http://10.0.0.1:8081", true).is_err());
    }
}
