use emiguard_backend::{
    config::Config,
    database,
    http::{AppState, router},
};
use std::process::ExitCode;

#[tokio::main]
async fn main() -> ExitCode {
    tracing_subscriber::fmt()
        .with_target(false)
        .without_time()
        .init();
    let mut config = match Config::from_env() {
        Ok(config) => config,
        Err(error) => {
            tracing::error!(%error, "configuration rejected");
            return ExitCode::FAILURE;
        }
    };
    let bind = config.bind;
    let pool = match database::pool(config.database.clone(), config.max_db_connections).await {
        Ok(pool) => pool,
        Err(_) => {
            tracing::error!("database readiness connection unavailable");
            return ExitCode::FAILURE;
        }
    };
    if config.production && !database::readiness_role_safe(&pool).await {
        tracing::error!("production readiness DB role is overprivileged");
        return ExitCode::FAILURE;
    }
    let native = match config.native.take() {
        Some(native) => match emiguard_backend::domain::NativeDomain::connect(native).await {
            Ok(domain) => Some(domain),
            Err(error) => {
                tracing::error!(%error,"native domain configuration rejected");
                return ExitCode::FAILURE;
            }
        },
        None => None,
    };
    let state = match AppState::new(config, pool) {
        Ok(state) => state.with_native(native),
        Err(_) => {
            tracing::error!("HTTP adapter could not be initialized");
            return ExitCode::FAILURE;
        }
    };
    let listener = match tokio::net::TcpListener::bind(bind).await {
        Ok(listener) => listener,
        Err(_) => {
            tracing::error!("API listener could not start");
            return ExitCode::FAILURE;
        }
    };
    tracing::info!("EMIGuard Rust backend started");
    if axum::serve(listener, router(state))
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .is_err()
    {
        tracing::error!("API server stopped unexpectedly");
        return ExitCode::FAILURE;
    }
    ExitCode::SUCCESS
}
