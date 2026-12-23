See the [current capability verification report](DEVICE_CAPABILITY_MATRIX.md) for the latest test results and limitations.

# Customer connectivity follow-up

The customer app used the selected list position after a successful scan. With multiple agreements this could display an older loan. CustomerActivity now checks the receipt and matches agreement_id against authenticated statement IDs. EmiCustomerApp keeps selection by ID across reordering. A missing linked row prompts refresh without spending another invitation. Pending selection is in memory and does not survive process death. Existing authorized statements remain available.

The previous redemption function could continue after ON CONFLICT DO NOTHING. Migration 20261223001600 requires a matching locked account row before consumption. The phone-auth test suppresses an insert, checks rejection and reuses the same invitation successfully once persistence is restored. All 76 local Node tests passed, including wrong identity, replay, real fixture EMI and void release. This does not reproduce the reported handset network failure.

See [incident evidence](CRITICAL_CONNECTIVITY_REPAIR.md), [capabilities](DEVICE_CAPABILITY_MATRIX.md), [build](ANDROID_BUILD_REPORT.md) and [open gates](REMAINING_BLOCKERS.md).

## Verified email and QR compatibility

The website can invite an email for a phone-only sale. After the verified account claimed access, the former redemption check rejected its missing sale email. The regression reproduced that rejection. Migration 01600 recognizes the existing exact shop, customer and verified account relationship when the sale has no email. It still rejects unrelated identities. The test now verifies six installments, the expected total, the correct statement and replay rejection. See [hosted verification](SUPABASE_MIGRATION_STATUS.md).

The app starts with email and checks Auth settings for SMS availability. The website validates invitation kind, loan and expiry. The shared matrix test checks the website encoder against Android ZXing. The website bundle built locally and was not published. No live customer invitation was consumed.
