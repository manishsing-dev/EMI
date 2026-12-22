# EMIGuard Issue Resolution Log

Tracks all 25 Notion audit issues (`EMIA-001`–`EMIA-025`) across `main` (`be44b06`) and `dev/final-stabilization-phase-2`.

## Verified Code-Level Status
- **Ready for Retest (code + automated tests complete, live/independent QA pending):** `EMIA-001`, `EMIA-002`, `EMIA-003`, `EMIA-004`, `EMIA-005`, `EMIA-008`, `EMIA-009` (Keystore AES-256-GCM + migration), `EMIA-012`, `EMIA-013`, `EMIA-014` (hash-fragment live onboarding link + optional email invite), `EMIA-015`, `EMIA-016`, `EMIA-017`, `EMIA-018`, `EMIA-019`, `EMIA-020`, `EMIA-022`, `EMIA-024`.
- **Open (awaiting live staging apply or physical hardware evidence):** `EMIA-006`, `EMIA-007`, `EMIA-011`, `EMIA-021`, `EMIA-023`.
- **Externally Blocked:** `EMIA-010` (official Android/Google/OEM financing authorization), `EMIA-025` (independent RBI-2026 legal review & pilot signoff).

## Phase 2 Additions
- `SecureDpcStore.kt`: AndroidKeyStore AES-256-GCM token encryption, automatic plaintext migration, tamper-safe `null` return, and wipe on release.
- `customer-web/portal.tsx`: Reads `#loan=...&token=...` fragment and immediately strips credentials from address bar/history via `history.replaceState`.
- `admin-web/main.tsx`: Adds **Copy borrower live link** using URL hash fragment (`#loan=...&token=...`).
- `tests/acceptance.test.ts`: Blank-DB 17-migration validation, zero-`42725` overload check, and full §11 ₹20,000 / ₹5,000 / 12% flat / ₹100 partial / reversal / `UNLOCK_PENDING → RELEASED_COMPLETED` test.
- `.github/workflows/ci.yml`: Extended to run on `push` to `main`, `pull_request` to `main`, and `push` to `dev/**`, including Android `lintDebug`.
