//! Stable provider-facing API families. These adapters retain the existing
//! service contracts; they are not fake local authentication/storage engines.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Provider {
    Auth,
    DataCompatibility,
    Storage,
    EdgeFunctions,
    Realtime,
}

impl Provider {
    pub fn prefix(self) -> &'static str {
        match self {
            Self::Auth => "/auth/v1",
            Self::DataCompatibility => "/rest/v1",
            Self::Storage => "/storage/v1",
            Self::EdgeFunctions => "/functions/v1",
            Self::Realtime => "/realtime/v1",
        }
    }

    pub fn for_path(path: &str) -> Option<Self> {
        [
            Self::Auth,
            Self::DataCompatibility,
            Self::Storage,
            Self::EdgeFunctions,
            Self::Realtime,
        ]
        .into_iter()
        .find(|provider| {
            path == provider.prefix()
                || path
                    .strip_prefix(provider.prefix())
                    .is_some_and(|suffix| suffix.starts_with('/'))
        })
    }
}

/// The already deployed service handlers retain provider-specific signing,
/// service-only SQL privileges, retries and webhooks. Native clients cannot
/// call those internal service RPCs as an anonymous/authenticated user.
pub const EDGE_FUNCTIONS: &[&str] = &[
    "push-dispatch",
    "integration-health",
    "sign-restore-code",
    "razorpay-sandbox",
];
pub const SERVICE_ONLY_RPCS: &[&str] = &[
    "claim_push",
    "finish_push",
    "attach_payment_link",
    "reconcile_payment_link",
];

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn fixed_namespace_matching() {
        assert_eq!(Provider::for_path("/auth/v1/token"), Some(Provider::Auth));
        assert_eq!(
            Provider::for_path("/storage/v1/object/private/test"),
            Some(Provider::Storage)
        );
        assert_eq!(Provider::for_path("/auth/v10/token"), None);
        assert_eq!(Provider::for_path("/private"), None);
        assert_eq!(EDGE_FUNCTIONS.len(), 4);
        assert_eq!(SERVICE_ONLY_RPCS.len(), 4);
    }
}
