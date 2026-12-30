# Company branding: scoped private media

The corporate branding page uses the existing organization-read/settings-manage RPC and private media Storage policies. No database grants or device controls change.

- Switching company, client instance or management role discards the old logo, metadata, signed preview and any local form draft. Explicit refresh or a changed request invalidates the prior result before rendering.
- The RPC may return zero or one row. A missing row is a valid unconfigured state; malformed or denied data is not. Logo references must match the exact company UUID and canonical branding/logo.(png|jpg|webp) path. Color values are six-digit hex only.
- Signed previews are accepted only from the configured Storage-compatible origin for the exact requested private logo path, with one token. No signed URL is logged or exported. The local preview is discarded before its two-minute signed lifetime; errors and expiry offer refresh.
- Existing editor actions remain available to the permitted company manager after a valid metadata load; cleanup only uses the validated company logo path. No automatic uploads or deletion were added.

Verification uses synthetic fixtures only. Browser tests cover delayed company switches, denied/malformed data, wrong preview references, local draft reset, role change, retry and mobile layout. No actual file uploads, deletions, company setting changes, or real-device tests are performed.
