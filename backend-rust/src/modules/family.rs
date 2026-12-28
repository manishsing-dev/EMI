// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn fg_add_safe_zone(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_add_safe_zone", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_add_schedule(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_add_schedule", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_add_web_rule(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_add_web_rule", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_archive_member(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_archive_member", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_create_family(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_create_family", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_device_ack_command(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_device_ack_command", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_device_poll_commands(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_device_poll_commands", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_device_report_location(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_device_report_location", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_device_report_status(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_device_report_status", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_device_request_time(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_device_request_time", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_device_trigger_sos(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_device_trigger_sos", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_family_snapshot(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_family_snapshot", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_guardian_trigger_sos(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_guardian_trigger_sos", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_issue_command(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_issue_command", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_issue_invitation(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_issue_invitation", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_record_manual_location(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_record_manual_location", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_redeem_invitation(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_redeem_invitation", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_resolve_sos(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_resolve_sos", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_resolve_time_request(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_resolve_time_request", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_revoke_invitation(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_revoke_invitation", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_set_member_location_sharing(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_set_member_location_sharing", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_set_my_location_sharing(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_set_my_location_sharing", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_toggle_schedule(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_toggle_schedule", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_toggle_web_rule(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_toggle_web_rule", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_unlink_device(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_unlink_device", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_update_policy(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_update_policy", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_update_retention(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_update_retention", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn fg_update_safe_zone(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("family"), "fg_update_safe_zone", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "fg_add_safe_zone" => fg_add_safe_zone(backend, credentials, input).await,
        "fg_add_schedule" => fg_add_schedule(backend, credentials, input).await,
        "fg_add_web_rule" => fg_add_web_rule(backend, credentials, input).await,
        "fg_archive_member" => fg_archive_member(backend, credentials, input).await,
        "fg_create_family" => fg_create_family(backend, credentials, input).await,
        "fg_device_ack_command" => fg_device_ack_command(backend, credentials, input).await,
        "fg_device_poll_commands" => fg_device_poll_commands(backend, credentials, input).await,
        "fg_device_report_location" => fg_device_report_location(backend, credentials, input).await,
        "fg_device_report_status" => fg_device_report_status(backend, credentials, input).await,
        "fg_device_request_time" => fg_device_request_time(backend, credentials, input).await,
        "fg_device_trigger_sos" => fg_device_trigger_sos(backend, credentials, input).await,
        "fg_family_snapshot" => fg_family_snapshot(backend, credentials, input).await,
        "fg_guardian_trigger_sos" => fg_guardian_trigger_sos(backend, credentials, input).await,
        "fg_issue_command" => fg_issue_command(backend, credentials, input).await,
        "fg_issue_invitation" => fg_issue_invitation(backend, credentials, input).await,
        "fg_record_manual_location" => fg_record_manual_location(backend, credentials, input).await,
        "fg_redeem_invitation" => fg_redeem_invitation(backend, credentials, input).await,
        "fg_resolve_sos" => fg_resolve_sos(backend, credentials, input).await,
        "fg_resolve_time_request" => fg_resolve_time_request(backend, credentials, input).await,
        "fg_revoke_invitation" => fg_revoke_invitation(backend, credentials, input).await,
        "fg_set_member_location_sharing" => fg_set_member_location_sharing(backend, credentials, input).await,
        "fg_set_my_location_sharing" => fg_set_my_location_sharing(backend, credentials, input).await,
        "fg_toggle_schedule" => fg_toggle_schedule(backend, credentials, input).await,
        "fg_toggle_web_rule" => fg_toggle_web_rule(backend, credentials, input).await,
        "fg_unlink_device" => fg_unlink_device(backend, credentials, input).await,
        "fg_update_policy" => fg_update_policy(backend, credentials, input).await,
        "fg_update_retention" => fg_update_retention(backend, credentials, input).await,
        "fg_update_safe_zone" => fg_update_safe_zone(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
