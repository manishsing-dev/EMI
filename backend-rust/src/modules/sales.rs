// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn archive_agreement(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "archive_agreement", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn cancel_agreement(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "cancel_agreement", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn complete_new_sale(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "complete_new_sale", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn complete_retail_sale(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "complete_retail_sale", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn return_cash_sale(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "return_cash_sale", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn return_console(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "return_console", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn sale_security_incidents(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "sale_security_incidents", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn schedule(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "schedule", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn void_wrong_sale(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("sales"), "void_wrong_sale", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "archive_agreement" => archive_agreement(backend, credentials, input).await,
        "cancel_agreement" => cancel_agreement(backend, credentials, input).await,
        "complete_new_sale" => complete_new_sale(backend, credentials, input).await,
        "complete_retail_sale" => complete_retail_sale(backend, credentials, input).await,
        "return_cash_sale" => return_cash_sale(backend, credentials, input).await,
        "return_console" => return_console(backend, credentials, input).await,
        "sale_security_incidents" => sale_security_incidents(backend, credentials, input).await,
        "schedule" => schedule(backend, credentials, input).await,
        "void_wrong_sale" => void_wrong_sale(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
