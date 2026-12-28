// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn get_shop_manual_control_mode(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("workspace"), "get_shop_manual_control_mode", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn integration_targets(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("workspace"), "integration_targets", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn report_restoration(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("workspace"), "report_restoration", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn retail_snapshot(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("workspace"), "retail_snapshot", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn set_shop_manual_control_mode(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("workspace"), "set_shop_manual_control_mode", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn update_shop_provisioning(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("workspace"), "update_shop_provisioning", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "get_shop_manual_control_mode" => get_shop_manual_control_mode(backend, credentials, input).await,
        "integration_targets" => integration_targets(backend, credentials, input).await,
        "report_restoration" => report_restoration(backend, credentials, input).await,
        "retail_snapshot" => retail_snapshot(backend, credentials, input).await,
        "set_shop_manual_control_mode" => set_shop_manual_control_mode(backend, credentials, input).await,
        "update_shop_provisioning" => update_shop_provisioning(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
