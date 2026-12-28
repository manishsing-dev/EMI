// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn set_inventory_integration(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("inventory"), "set_inventory_integration", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "set_inventory_integration" => set_inventory_integration(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
