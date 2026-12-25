# EMIGuard QR Enrollment Validation Report

**Branch:** `dev/phase-4-enrollment-validation`  
**Schema Backing:** Migration #16 (`enrollment_persistence_and_provisioning.sql`) + Migration #19 (`phase4_qr_enrollment_validation.sql`)  
**Automated Test Coverage:** `tests/phase4-enrollment.test.ts`, `tests/new-sale.test.ts`, `tests/sale-utils.test.ts` (all passing inside `npm test` **49/49**)

---

## 1. The 4 Distinct QR Types

EMIGuard separates QR flows so staff and borrowers never confuse a reference code or login link with Android management enrollment or commercial financing authorization:

| # | `qr_kind` (DB Enum) | Purpose | Current Status | Proof of Management / Auth? |
| --- | --- | --- | --- | --- |
| 1 | `device_registration` | Links a financed device record (`enrollment_reference` + agreement) to shop records during counter sale | Implemented & persisted | **No** — records reference only |
| 2 | `customer_link` | Hash-fragment live borrower portal link (`#loan=...&token=...`, scrubbed via `history.replaceState`) | Implemented in `admin-web/main.tsx` + `customer-web/portal.tsx` | **No** — read-only borrower access only |
| 3 | `managed_test_enrollment` | Standard Android Enterprise Device Owner QR (`EXTRA_PROVISIONING_ADMIN_EXTRAS_BUNDLE`) for **authorized lab/shop test hardware** (requires HTTPS `apk_download_url` + 43-char Base64URL `apk_sha256` in Settings) | Implemented & QR matrix round-trip verified via `jsQR` (v1–v18) | **No** until a token-backed device heartbeat/ACK populates `verified_device_state` |
| 4 | `official_dlc_partner` | Reserved track for Google-confirmed Device Lock Controller partners (**Globetek** / **Trustonic**) | Contract reserved (`OfficialDlcPartner` enum); UI clearly notes pending authorization | **No** — blocked until `EMIA-010` completes |

---

## 2. Server-Side Session Security Controls (Migration #19)

Table: `emilock_private.enrollment_qr_sessions` (RLS enabled; all direct access revoked from `public`, `anon`, and `authenticated`):

- **Hashed storage only:** Raw 64-hex session codes are returned **once** at issuance; only `code_sha256` is stored in PostgreSQL.
- **Expiring TTL:** `p_ttl_minutes` clamped strictly to `[5, 10080]` (5 min to 7 days; default 24 hours).
- **Single-use atomic consumption:** `validate_and_consume_qr_session` uses `SELECT ... FOR UPDATE` inside a transaction and marks `status = 'consumed'`, `consumed_at = now()`.
- **Auto-revocation on re-issue:** Calling `issue_qr_session` for the same `(shop, loan, qr_kind)` immediately revokes any prior `issued` session for that pair.
- **Tenant & role isolation:** Both RPCs require `aal2` + `owner` membership in `p_shop`. Cross-shop lookups and `anon` calls fail with SQLSTATE `42501`.
- **Audit trail:** Every issuance and consumption writes an immutable entry to `compliance_audit_logs` (`qr_session.issued`, `qr_session.consumed`).

---

## 3. Verified Error & Edge-Case Behavior (`tests/phase4-enrollment.test.ts`)

| Test Case | Expected Behavior | Verified Result |
| --- | --- | --- |
| Newly issued `managed_test_enrollment` session | `commercial_authorized === false` | **PASS** |
| Re-issuing same `(shop, loan, qr_kind)` | Prior session fails with `/revoked/` | **PASS** |
| Consuming valid code with wrong `qr_kind` (`customer_link`) | Rejected with `/mismatch/` | **PASS** |
| Consuming valid code once | Succeeds; `management_verified === false` | **PASS** |
| Re-consuming already-consumed code | Rejected with SQLSTATE `23505` | **PASS** |
| Reading `list_registered_devices_overview` before heartbeat | `requested_state = 'ACTIVE_UNRESTRICTED'`, `verified_device_state = null` | **PASS** |
| Token-backed anonymous `device_send_heartbeat` | Populates `verified_device_state = 'SIMULATED_UNRESTRICTED'` and `last_communication_at` | **PASS** |
| `anon` calling `list_registered_devices_overview` | Rejected with SQLSTATE `42501` | **PASS** |
| Other shop owner reading overview / issuing session | Rejected with SQLSTATE `42501` | **PASS** |

---

## 4. Requested State vs. Independently Verified State

In **Admin Web → Compatibility** (`admin-web/src/modules/devices/pages/compatibility.tsx`), the **Registered Devices — Requested vs. Verified State** panel explicitly displays two separate columns backed by `public.list_registered_devices_overview`:

1. **`requested_state`** — Server-derived policy state (`emilock_private.derive_compliance_state`), e.g. `ACTIVE_UNRESTRICTED`, `UNLOCK_PENDING`, etc.
2. **`verified_device_state`** — Last state actually reported by the device via `public.device_heartbeats` (`null` until a device checks in with a valid token).

A QR scan alone never populates `verified_device_state` and never marks a device as commercially authorized.
