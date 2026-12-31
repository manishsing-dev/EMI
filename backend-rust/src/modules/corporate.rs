// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn corporate_accept_consent_by_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_accept_consent_by_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_accept_invitation(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_accept_invitation", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_acknowledge_disclosure(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_acknowledge_disclosure", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_agreement_receipt(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_agreement_receipt", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_allocate_licenses(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_allocate_licenses", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_allocate_term(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_allocate_term", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_allocation_page(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_allocation_page", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_application_verification(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_application_verification", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_asset_details(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_asset_details", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_asset_policy_status(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_asset_policy_status", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_assign_device(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_assign_device", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_assignment_history(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_assignment_history", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_case_diagnostics(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_case_diagnostics", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_change_asset_assignment(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_change_asset_assignment", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_change_company_member(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_change_company_member", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_clear_company_recovery_accounts(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_clear_company_recovery_accounts", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_company_branding(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_company_branding", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_company_support(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_company_support", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_compliance_page(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_compliance_page", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_create_asset(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_create_asset", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_create_unit(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_create_unit", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_decide_enterprise_recovery(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_decide_enterprise_recovery", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_device_assignment_summary(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_device_assignment_summary", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_device_desired_policy(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_device_desired_policy", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_device_disclosure(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_device_disclosure", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_device_profile(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_device_profile", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_device_snapshot(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_device_snapshot", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_device_support(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_device_support", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_directory_access(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_directory_access", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_effective_policy_by_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_effective_policy_by_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_employee_directory(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_employee_directory", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_enterprise_recovery_by_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_enterprise_recovery_by_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_enterprise_recovery_status(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_enterprise_recovery_status", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_get_company_recovery_accounts(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_get_company_recovery_accounts", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_import_employees(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_import_employees", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_inventory_page(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_inventory_page", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_invite_member(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_invite_member", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_license_totals(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_license_totals", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_license_usage(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_license_usage", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_list_applications(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_list_applications", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_list_company_members(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_list_company_members", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_list_employees(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_list_employees", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_list_managed_apps(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_list_managed_apps", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_list_workspaces(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_list_workspaces", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_management_requests(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_management_requests", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_offboard_batch(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_offboard_batch", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_offboard_employee(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_offboard_employee", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_onboarding(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_onboarding", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_open_support_case(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_open_support_case", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_operations_report(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_operations_report", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_people(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_people", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_platform_companies(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_platform_companies", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_platform_overview(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_platform_overview", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_prepare_enterprise_recovery(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_prepare_enterprise_recovery", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_prepare_enterprise_recovery_from_defaults(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_prepare_enterprise_recovery_from_defaults", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_publish_consent_version(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_publish_consent_version", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_publish_device_policy(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_publish_device_policy", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_publish_disclosure(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_publish_disclosure", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_recent_activity(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_recent_activity", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_record_recovery_reset_test(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_record_recovery_reset_test", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_registration_documents(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_registration_documents", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_reply_support_case(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_reply_support_case", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_report_archive(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_report_archive", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_report_recovery_incident(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_report_recovery_incident", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_request_managed_app(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_request_managed_app", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_request_managed_app_intent(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_request_managed_app_intent", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_request_seats(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_request_seats", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_reserve_asset_enrollment(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_reserve_asset_enrollment", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_resolve_recovery_incident(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_resolve_recovery_incident", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_return_device(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_return_device", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_review_company_application(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_review_company_application", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_review_seats(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_review_seats", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_saas_asset_history(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_saas_asset_history", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_save_branding(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_save_branding", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_save_company_recovery_accounts(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_save_company_recovery_accounts", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_save_employee(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_save_employee", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_save_managed_policy(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_save_managed_policy", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_save_onboarding(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_save_onboarding", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_save_profile(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_save_profile", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_save_support(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_save_support", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_schedule_reports(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_schedule_reports", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_search_employees(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_search_employees", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_seat_requests(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_seat_requests", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_set_company_admin_state(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_set_company_admin_state", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_set_directory_scope(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_set_directory_scope", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_set_employee_active(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_set_employee_active", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_set_offline_review_hours(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_set_offline_review_hours", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_set_product_access(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_set_product_access", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_submit_verified_company(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_submit_verified_company", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_support_cases(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_support_cases", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_support_messages(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_support_messages", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_update_allocation(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_update_allocation", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_upsert_employee(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_upsert_employee", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_upsert_policy(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_upsert_policy", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_upsert_settings(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_upsert_settings", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_workspace_context(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_workspace_context", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_workspace_notices(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_workspace_notices", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn corporate_workspace_summary(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("corporate"), "corporate_workspace_summary", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "corporate_accept_consent_by_token" => corporate_accept_consent_by_token(backend, credentials, input).await,
        "corporate_accept_invitation" => corporate_accept_invitation(backend, credentials, input).await,
        "corporate_acknowledge_disclosure" => corporate_acknowledge_disclosure(backend, credentials, input).await,
        "corporate_agreement_receipt" => corporate_agreement_receipt(backend, credentials, input).await,
        "corporate_allocate_licenses" => corporate_allocate_licenses(backend, credentials, input).await,
        "corporate_allocate_term" => corporate_allocate_term(backend, credentials, input).await,
        "corporate_allocation_page" => corporate_allocation_page(backend, credentials, input).await,
        "corporate_application_verification" => corporate_application_verification(backend, credentials, input).await,
        "corporate_asset_details" => corporate_asset_details(backend, credentials, input).await,
        "corporate_asset_policy_status" => corporate_asset_policy_status(backend, credentials, input).await,
        "corporate_assign_device" => corporate_assign_device(backend, credentials, input).await,
        "corporate_assignment_history" => corporate_assignment_history(backend, credentials, input).await,
        "corporate_case_diagnostics" => corporate_case_diagnostics(backend, credentials, input).await,
        "corporate_change_asset_assignment" => corporate_change_asset_assignment(backend, credentials, input).await,
        "corporate_change_company_member" => corporate_change_company_member(backend, credentials, input).await,
        "corporate_clear_company_recovery_accounts" => corporate_clear_company_recovery_accounts(backend, credentials, input).await,
        "corporate_company_branding" => corporate_company_branding(backend, credentials, input).await,
        "corporate_company_support" => corporate_company_support(backend, credentials, input).await,
        "corporate_compliance_page" => corporate_compliance_page(backend, credentials, input).await,
        "corporate_create_asset" => corporate_create_asset(backend, credentials, input).await,
        "corporate_create_unit" => corporate_create_unit(backend, credentials, input).await,
        "corporate_decide_enterprise_recovery" => corporate_decide_enterprise_recovery(backend, credentials, input).await,
        "corporate_device_assignment_summary" => corporate_device_assignment_summary(backend, credentials, input).await,
        "corporate_device_desired_policy" => corporate_device_desired_policy(backend, credentials, input).await,
        "corporate_device_disclosure" => corporate_device_disclosure(backend, credentials, input).await,
        "corporate_device_profile" => corporate_device_profile(backend, credentials, input).await,
        "corporate_device_snapshot" => corporate_device_snapshot(backend, credentials, input).await,
        "corporate_device_support" => corporate_device_support(backend, credentials, input).await,
        "corporate_directory_access" => corporate_directory_access(backend, credentials, input).await,
        "corporate_effective_policy_by_token" => corporate_effective_policy_by_token(backend, credentials, input).await,
        "corporate_employee_directory" => corporate_employee_directory(backend, credentials, input).await,
        "corporate_enterprise_recovery_by_token" => corporate_enterprise_recovery_by_token(backend, credentials, input).await,
        "corporate_enterprise_recovery_status" => corporate_enterprise_recovery_status(backend, credentials, input).await,
        "corporate_get_company_recovery_accounts" => corporate_get_company_recovery_accounts(backend, credentials, input).await,
        "corporate_import_employees" => corporate_import_employees(backend, credentials, input).await,
        "corporate_inventory_page" => corporate_inventory_page(backend, credentials, input).await,
        "corporate_invite_member" => corporate_invite_member(backend, credentials, input).await,
        "corporate_license_totals" => corporate_license_totals(backend, credentials, input).await,
        "corporate_license_usage" => corporate_license_usage(backend, credentials, input).await,
        "corporate_list_applications" => corporate_list_applications(backend, credentials, input).await,
        "corporate_list_company_members" => corporate_list_company_members(backend, credentials, input).await,
        "corporate_list_employees" => corporate_list_employees(backend, credentials, input).await,
        "corporate_list_managed_apps" => corporate_list_managed_apps(backend, credentials, input).await,
        "corporate_list_workspaces" => corporate_list_workspaces(backend, credentials, input).await,
        "corporate_management_requests" => corporate_management_requests(backend, credentials, input).await,
        "corporate_offboard_batch" => corporate_offboard_batch(backend, credentials, input).await,
        "corporate_offboard_employee" => corporate_offboard_employee(backend, credentials, input).await,
        "corporate_onboarding" => corporate_onboarding(backend, credentials, input).await,
        "corporate_open_support_case" => corporate_open_support_case(backend, credentials, input).await,
        "corporate_operations_report" => corporate_operations_report(backend, credentials, input).await,
        "corporate_people" => corporate_people(backend, credentials, input).await,
        "corporate_platform_companies" => corporate_platform_companies(backend, credentials, input).await,
        "corporate_platform_overview" => corporate_platform_overview(backend, credentials, input).await,
        "corporate_prepare_enterprise_recovery" => corporate_prepare_enterprise_recovery(backend, credentials, input).await,
        "corporate_prepare_enterprise_recovery_from_defaults" => corporate_prepare_enterprise_recovery_from_defaults(backend, credentials, input).await,
        "corporate_publish_consent_version" => corporate_publish_consent_version(backend, credentials, input).await,
        "corporate_publish_device_policy" => corporate_publish_device_policy(backend, credentials, input).await,
        "corporate_publish_disclosure" => corporate_publish_disclosure(backend, credentials, input).await,
        "corporate_recent_activity" => corporate_recent_activity(backend, credentials, input).await,
        "corporate_record_recovery_reset_test" => corporate_record_recovery_reset_test(backend, credentials, input).await,
        "corporate_registration_documents" => corporate_registration_documents(backend, credentials, input).await,
        "corporate_reply_support_case" => corporate_reply_support_case(backend, credentials, input).await,
        "corporate_report_archive" => corporate_report_archive(backend, credentials, input).await,
        "corporate_report_recovery_incident" => corporate_report_recovery_incident(backend, credentials, input).await,
        "corporate_request_managed_app" => corporate_request_managed_app(backend, credentials, input).await,
        "corporate_request_managed_app_intent" => corporate_request_managed_app_intent(backend, credentials, input).await,
        "corporate_request_seats" => corporate_request_seats(backend, credentials, input).await,
        "corporate_reserve_asset_enrollment" => corporate_reserve_asset_enrollment(backend, credentials, input).await,
        "corporate_resolve_recovery_incident" => corporate_resolve_recovery_incident(backend, credentials, input).await,
        "corporate_return_device" => corporate_return_device(backend, credentials, input).await,
        "corporate_review_company_application" => corporate_review_company_application(backend, credentials, input).await,
        "corporate_review_seats" => corporate_review_seats(backend, credentials, input).await,
        "corporate_saas_asset_history" => corporate_saas_asset_history(backend, credentials, input).await,
        "corporate_save_branding" => corporate_save_branding(backend, credentials, input).await,
        "corporate_save_company_recovery_accounts" => corporate_save_company_recovery_accounts(backend, credentials, input).await,
        "corporate_save_employee" => corporate_save_employee(backend, credentials, input).await,
        "corporate_save_managed_policy" => corporate_save_managed_policy(backend, credentials, input).await,
        "corporate_save_onboarding" => corporate_save_onboarding(backend, credentials, input).await,
        "corporate_save_profile" => corporate_save_profile(backend, credentials, input).await,
        "corporate_save_support" => corporate_save_support(backend, credentials, input).await,
        "corporate_schedule_reports" => corporate_schedule_reports(backend, credentials, input).await,
        "corporate_search_employees" => corporate_search_employees(backend, credentials, input).await,
        "corporate_seat_requests" => corporate_seat_requests(backend, credentials, input).await,
        "corporate_set_company_admin_state" => corporate_set_company_admin_state(backend, credentials, input).await,
        "corporate_set_directory_scope" => corporate_set_directory_scope(backend, credentials, input).await,
        "corporate_set_employee_active" => corporate_set_employee_active(backend, credentials, input).await,
        "corporate_set_offline_review_hours" => corporate_set_offline_review_hours(backend, credentials, input).await,
        "corporate_set_product_access" => corporate_set_product_access(backend, credentials, input).await,
        "corporate_submit_verified_company" => corporate_submit_verified_company(backend, credentials, input).await,
        "corporate_support_cases" => corporate_support_cases(backend, credentials, input).await,
        "corporate_support_messages" => corporate_support_messages(backend, credentials, input).await,
        "corporate_update_allocation" => corporate_update_allocation(backend, credentials, input).await,
        "corporate_upsert_employee" => corporate_upsert_employee(backend, credentials, input).await,
        "corporate_upsert_policy" => corporate_upsert_policy(backend, credentials, input).await,
        "corporate_upsert_settings" => corporate_upsert_settings(backend, credentials, input).await,
        "corporate_workspace_context" => corporate_workspace_context(backend, credentials, input).await,
        "corporate_workspace_notices" => corporate_workspace_notices(backend, credentials, input).await,
        "corporate_workspace_summary" => corporate_workspace_summary(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
