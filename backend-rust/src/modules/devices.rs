// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn admin_device_release(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "admin_device_release", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn check_device_identifiers(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "check_device_identifiers", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn complete_device_control_command(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "complete_device_control_command", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn customer_device_policy(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "customer_device_policy", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_ack_command(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_ack_command", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_control_overview(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_control_overview", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_poll_commands(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_poll_commands", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_push(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_push", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_report_capabilities_by_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_report_capabilities_by_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_report_command_state(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_report_command_state", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_report_health_by_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_report_health_by_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_report_location(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_report_location", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_send_heartbeat(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_send_heartbeat", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_sla_report(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_sla_report", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_submit_recovery_location(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_submit_recovery_location", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn device_void_release_eligible(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "device_void_release_eligible", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn enroll_device(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "enroll_device", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn exchange_enrollment_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "exchange_enrollment_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn issue_device_control_command(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "issue_device_control_command", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn issue_device_enrollment_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "issue_device_enrollment_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn list_device_compatibility(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "list_device_compatibility", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn list_registered_devices_overview(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "list_registered_devices_overview", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn lookup_device_enrollment(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "lookup_device_enrollment", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn push_console(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "push_console", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn record_device_handover(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "record_device_handover", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn record_device_notice(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "record_device_notice", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn record_device_return(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "record_device_return", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn register_device_inventory(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "register_device_inventory", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn renew_device_credential(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "renew_device_credential", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn revoke_device_enrollment_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "revoke_device_enrollment_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn update_agreement_enrollment_status(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "update_agreement_enrollment_status", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn upsert_device_compatibility(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "upsert_device_compatibility", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn upsert_device_master(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("devices"), "upsert_device_master", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "admin_device_release" => admin_device_release(backend, credentials, input).await,
        "check_device_identifiers" => check_device_identifiers(backend, credentials, input).await,
        "complete_device_control_command" => complete_device_control_command(backend, credentials, input).await,
        "customer_device_policy" => customer_device_policy(backend, credentials, input).await,
        "device_ack_command" => device_ack_command(backend, credentials, input).await,
        "device_control_overview" => device_control_overview(backend, credentials, input).await,
        "device_poll_commands" => device_poll_commands(backend, credentials, input).await,
        "device_push" => device_push(backend, credentials, input).await,
        "device_report_capabilities_by_token" => device_report_capabilities_by_token(backend, credentials, input).await,
        "device_report_command_state" => device_report_command_state(backend, credentials, input).await,
        "device_report_health_by_token" => device_report_health_by_token(backend, credentials, input).await,
        "device_report_location" => device_report_location(backend, credentials, input).await,
        "device_send_heartbeat" => device_send_heartbeat(backend, credentials, input).await,
        "device_sla_report" => device_sla_report(backend, credentials, input).await,
        "device_submit_recovery_location" => device_submit_recovery_location(backend, credentials, input).await,
        "device_void_release_eligible" => device_void_release_eligible(backend, credentials, input).await,
        "enroll_device" => enroll_device(backend, credentials, input).await,
        "exchange_enrollment_token" => exchange_enrollment_token(backend, credentials, input).await,
        "issue_device_control_command" => issue_device_control_command(backend, credentials, input).await,
        "issue_device_enrollment_token" => issue_device_enrollment_token(backend, credentials, input).await,
        "list_device_compatibility" => list_device_compatibility(backend, credentials, input).await,
        "list_registered_devices_overview" => list_registered_devices_overview(backend, credentials, input).await,
        "lookup_device_enrollment" => lookup_device_enrollment(backend, credentials, input).await,
        "push_console" => push_console(backend, credentials, input).await,
        "record_device_handover" => record_device_handover(backend, credentials, input).await,
        "record_device_notice" => record_device_notice(backend, credentials, input).await,
        "record_device_return" => record_device_return(backend, credentials, input).await,
        "register_device_inventory" => register_device_inventory(backend, credentials, input).await,
        "renew_device_credential" => renew_device_credential(backend, credentials, input).await,
        "revoke_device_enrollment_token" => revoke_device_enrollment_token(backend, credentials, input).await,
        "update_agreement_enrollment_status" => update_agreement_enrollment_status(backend, credentials, input).await,
        "upsert_device_compatibility" => upsert_device_compatibility(backend, credentials, input).await,
        "upsert_device_master" => upsert_device_master(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
