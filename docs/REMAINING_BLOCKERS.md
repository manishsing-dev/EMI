# Release blockers

- Supabase lists no restorable physical backup and PITR is disabled. Verify restore in isolation before applying 01700. Hosted history ends at 01600. Do not apply the disabled restriction draft.
- The configured backend is production. Use two authorized test identities and spare handsets for the QR, recovery and release matrix. No commercial restriction is authorized.
- Server push requires the dedicated Firebase sender and dispatcher secret configuration. Delivery, security alerts and receipt-specific notifications remain unverified.
- Phone OTP is off. Email sign-in remains available. Separate staging configuration, production signing and full administrator parity are outstanding.
- [Detailed capability evidence](DEVICE_CAPABILITY_MATRIX.md) and [test APKs](ANDROID_BUILD_REPORT.md).
