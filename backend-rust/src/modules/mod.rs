// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use serde_json::Value;

pub mod compliance;
pub mod corporate;
pub mod customers;
pub mod devices;
pub mod family;
pub mod inventory;
pub mod payments;
pub mod sales;
pub mod shared;
pub mod staff;
pub mod workspace;

#[derive(Clone, Copy)]
pub struct RpcCredentials<'a> {
    pub api_key: Option<&'a str>,
    pub bearer: Option<&'a str>,
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, domain: Option<&str>, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    let resolved = domain.or_else(|| crate::rpc_catalog::contracts().iter().find(|c| c.name == name && c.native_candidate).map(|c| c.domain.as_str()));
    match resolved {
        Some("compliance") => compliance::dispatch(backend, name, credentials, input).await,
        Some("corporate") => corporate::dispatch(backend, name, credentials, input).await,
        Some("customers") => customers::dispatch(backend, name, credentials, input).await,
        Some("devices") => devices::dispatch(backend, name, credentials, input).await,
        Some("family") => family::dispatch(backend, name, credentials, input).await,
        Some("inventory") => inventory::dispatch(backend, name, credentials, input).await,
        Some("payments") => payments::dispatch(backend, name, credentials, input).await,
        Some("sales") => sales::dispatch(backend, name, credentials, input).await,
        Some("shared") => shared::dispatch(backend, name, credentials, input).await,
        Some("staff") => staff::dispatch(backend, name, credentials, input).await,
        Some("workspace") => workspace::dispatch(backend, name, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
