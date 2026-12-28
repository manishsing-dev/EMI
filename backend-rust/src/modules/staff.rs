// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn branch_admin(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("staff"), "branch_admin", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn branch_workspace(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("staff"), "branch_workspace", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn claim_owner(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("staff"), "claim_owner", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn my_branches(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("staff"), "my_branches", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn set_staff(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("staff"), "set_staff", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn staff_list(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("staff"), "staff_list", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "branch_admin" => branch_admin(backend, credentials, input).await,
        "branch_workspace" => branch_workspace(backend, credentials, input).await,
        "claim_owner" => claim_owner(backend, credentials, input).await,
        "my_branches" => my_branches(backend, credentials, input).await,
        "set_staff" => set_staff(backend, credentials, input).await,
        "staff_list" => staff_list(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
