# Device Release & Cross-Branch Test Matrix

## Verified Automated Scenarios (`npm test` — 75/75 PASS)

| Scenario | Verified Result |
| --- | --- |
| Fully paid agreement + release command + verified receipt (`acceptance.test.ts`, `device-financing.test.ts`) | **PASS** |
| Voided enrolled agreement holds `devices.sold = true` while release pending (`p0-hardening.test.ts`) | **PASS** |
| Voided enrolled agreement delivers `RELEASE_DEVICE` & accepts authorized ACK when `net_paid = 0` (`p0-hardening.test.ts`) | **PASS** |
| Wrong/cross-token ACK rejected with `42501 Forbidden` (`p0-hardening.test.ts`) | **PASS** |
| Replay ACK is idempotent (exactly 1 `release_receipts` row) (`p0-hardening.test.ts`) | **PASS** |
| Commercial restriction ACK (`PARTIAL_RESTRICT`/`FULL_RESTRICT`) blocked (`20261223001400`) | **PASS** |
| Return closure remains separate from confirmed device release (`redesign-lifecycle.test.ts`) | **PASS** |
| Same-shop cross-branch isolation (Branch A staff blocked from reading/collecting Branch B loan) (`p0-hardening.test.ts`) | **PASS** |
| Unconsented `device_report_location` rejected (`42501`) (`p0-hardening.test.ts`) | **PASS** |
| AAL1 rejected on all 5 hardened `SECURITY DEFINER` RPCs (`p0-hardening.test.ts`) | **PASS** |
| Security incident invalid filter rejected + `compliance_audit_logs` row written + cross-shop denied (`p0-hardening.test.ts`) | **PASS** |

## Unverified (Requires Physical Hardware / Real Multi-Connection DB)
- Online/offline transitions on physical OEM handsets, camera QR scan, factory-reset Device Owner provisioning, reboot persistence, `clearDeviceOwnerApp()` OS verification, FCM wake delivery, and ordinary uninstall post-release.
- Multi-connection concurrent ACK/payment races against real PostgreSQL.
