// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn export_compliance_audit(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("compliance"), "export_compliance_audit", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn security_incident_index(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("compliance"), "security_incident_index", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn update_shop_compliance(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("compliance"), "update_shop_compliance", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn update_shop_support(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("compliance"), "update_shop_support", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "export_compliance_audit" => export_compliance_audit(backend, credentials, input).await,
        "security_incident_index" => security_incident_index(backend, credentials, input).await,
        "update_shop_compliance" => update_shop_compliance(backend, credentials, input).await,
        "update_shop_support" => update_shop_support(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
