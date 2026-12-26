// @generated from checked-in migration RPC contracts. Do not edit.
use crate::domain::{DomainError, NativeDomain, RpcOutput};
use crate::modules::RpcCredentials;
use serde_json::Value;

#[rustfmt::skip]
pub async fn borrower_status_by_token(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "borrower_status_by_token", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn claim_customer_access(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "claim_customer_access", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn claim_guarantor_access(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "claim_guarantor_access", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn create_guarantor(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "create_guarantor", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn customer_document(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "customer_document", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn customer_open_dispute(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "customer_open_dispute", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn customer_statement(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "customer_statement", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn guarantor_dashboard(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "guarantor_dashboard", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn guarantor_overview(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "guarantor_overview", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn invite_customer(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "invite_customer", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn invite_guarantor(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "invite_guarantor", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn link_agreement_guarantor(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "link_agreement_guarantor", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn link_customer(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "link_customer", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn link_sale_guarantor(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "link_sale_guarantor", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn lookup_customer_by_phone(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "lookup_customer_by_phone", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn manage_borrower_link(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "manage_borrower_link", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn read_borrower_link(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "read_borrower_link", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn redeem_customer_qr_link(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "redeem_customer_qr_link", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn revoke_sale_guarantor(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "revoke_sale_guarantor", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn unlink_agreement_guarantor(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "unlink_agreement_guarantor", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn unlink_customer(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "unlink_customer", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn unlink_guarantor_account(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "unlink_guarantor_account", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn upsert_customer_profile(backend: &NativeDomain, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    backend.call_rpc(Some("customers"), "upsert_customer_profile", credentials.api_key, credentials.bearer, input).await
}

#[rustfmt::skip]
pub async fn dispatch(backend: &NativeDomain, name: &str, credentials: RpcCredentials<'_>, input: Value) -> Result<RpcOutput, DomainError> {
    match name {
        "borrower_status_by_token" => borrower_status_by_token(backend, credentials, input).await,
        "claim_customer_access" => claim_customer_access(backend, credentials, input).await,
        "claim_guarantor_access" => claim_guarantor_access(backend, credentials, input).await,
        "create_guarantor" => create_guarantor(backend, credentials, input).await,
        "customer_document" => customer_document(backend, credentials, input).await,
        "customer_open_dispute" => customer_open_dispute(backend, credentials, input).await,
        "customer_statement" => customer_statement(backend, credentials, input).await,
        "guarantor_dashboard" => guarantor_dashboard(backend, credentials, input).await,
        "guarantor_overview" => guarantor_overview(backend, credentials, input).await,
        "invite_customer" => invite_customer(backend, credentials, input).await,
        "invite_guarantor" => invite_guarantor(backend, credentials, input).await,
        "link_agreement_guarantor" => link_agreement_guarantor(backend, credentials, input).await,
        "link_customer" => link_customer(backend, credentials, input).await,
        "link_sale_guarantor" => link_sale_guarantor(backend, credentials, input).await,
        "lookup_customer_by_phone" => lookup_customer_by_phone(backend, credentials, input).await,
        "manage_borrower_link" => manage_borrower_link(backend, credentials, input).await,
        "read_borrower_link" => read_borrower_link(backend, credentials, input).await,
        "redeem_customer_qr_link" => redeem_customer_qr_link(backend, credentials, input).await,
        "revoke_sale_guarantor" => revoke_sale_guarantor(backend, credentials, input).await,
        "unlink_agreement_guarantor" => unlink_agreement_guarantor(backend, credentials, input).await,
        "unlink_customer" => unlink_customer(backend, credentials, input).await,
        "unlink_guarantor_account" => unlink_guarantor_account(backend, credentials, input).await,
        "upsert_customer_profile" => upsert_customer_profile(backend, credentials, input).await,
        _ => Err(DomainError::Plan(crate::rpc_catalog::PlanError::NotFound)),
    }
}
