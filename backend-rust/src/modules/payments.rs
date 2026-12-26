// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn cash_close(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("payments"), "cash_close", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn payment_link_console(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("payments"), "payment_link_console", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn post_cash(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("payments"), "post_cash", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn post_payment(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("payments"), "post_payment", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn post_sale_payment(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("payments"), "post_sale_payment", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "cash_close" => cash_close(backend, credentials, input).await,
        "payment_link_console" => payment_link_console(backend, credentials, input).await,
        "post_cash" => post_cash(backend, credentials, input).await,
        "post_payment" => post_payment(backend, credentials, input).await,
        "post_sale_payment" => post_sale_payment(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
