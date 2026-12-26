// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn archive_records(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "archive_records", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn can_access_kyc(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "can_access_kyc", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn cash_shift(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "cash_shift", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn data_management_summary(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "data_management_summary", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn is_platform_admin(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "is_platform_admin", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn is_within_ist_contact_window(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "is_within_ist_contact_window", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn issue_corporate_remote_wipe(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "issue_corporate_remote_wipe", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn issue_qr_session(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "issue_qr_session", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn operations_summary(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "operations_summary", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn queue_automated_reminder(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "queue_automated_reminder", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn record_kyc_document(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "record_kyc_document", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn restoration_console(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "restoration_console", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn review_kyc_document(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "review_kyc_document", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn set_qa_fixture_mode(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "set_qa_fixture_mode", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn validate_and_consume_qr_session(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("shared"), "validate_and_consume_qr_session", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "archive_records" => archive_records(backend, credentials, input).await,
        "can_access_kyc" => can_access_kyc(backend, credentials, input).await,
        "cash_shift" => cash_shift(backend, credentials, input).await,
        "data_management_summary" => data_management_summary(backend, credentials, input).await,
        "is_platform_admin" => is_platform_admin(backend, credentials, input).await,
        "is_within_ist_contact_window" => is_within_ist_contact_window(backend, credentials, input).await,
        "issue_corporate_remote_wipe" => issue_corporate_remote_wipe(backend, credentials, input).await,
        "issue_qr_session" => issue_qr_session(backend, credentials, input).await,
        "operations_summary" => operations_summary(backend, credentials, input).await,
        "queue_automated_reminder" => queue_automated_reminder(backend, credentials, input).await,
        "record_kyc_document" => record_kyc_document(backend, credentials, input).await,
        "restoration_console" => restoration_console(backend, credentials, input).await,
        "review_kyc_document" => review_kyc_document(backend, credentials, input).await,
        "set_qa_fixture_mode" => set_qa_fixture_mode(backend, credentials, input).await,
        "validate_and_consume_qr_session" => validate_and_consume_qr_session(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
