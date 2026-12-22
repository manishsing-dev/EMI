# EMIGuard Token & Session Authentication Audit (`EMIA-001`, `EMIA-005`, `EMIA-008`, `EMIA-009`, `SEC-03`)

## Root Causes Found
1. **No Encrypted Persistence Across App Restart (`EMIA-009`, `SEC-03`):** `PortalRepository.session` lived purely in memory, logging customers out on every app kill or phone reboot.
2. **Unsynchronized `refresh_token` Race Condition (`EMIA-001`, `EMIA-005`):** Simultaneous expired requests fired duplicate `refresh_token` calls without locking; the second failed token rotation and wiped the session.
3. **Inconsistent Refresh Retry Coverage (`EMIA-008`):** `claimAccess`, `openDispute`, `sendHeartbeat`, `pollCommands`, and `ackCommand` did not retry after refreshing an expired access token.

## Corrections Implemented
- **`SecureDpcStore.kt`:** Added `saveSession()`, `readSession()`, and `clearSession()` backed by the existing **AndroidKeyStore AES-256-GCM** `TokenCipher` (`enc_session_access_v1`, `enc_session_refresh_v1`). No plaintext tokens stored; cleared automatically on sign-out, password change, or revoked refresh token.
- **`SessionCoordinator.kt` *(new pure-Kotlin coordinator)*:**
  - Single-flight `Mutex` synchronization ensures **concurrent `401` responses execute exactly ONE `refresh_token` request**.
  - Reuses freshly refreshed token for waiting coroutines.
  - Automatically wipes stored encrypted session when refresh fails/is revoked.
- **`PortalRepository.kt`:** Delegates all authenticated RPCs (`statements`, `claimAccess`, `openDispute`, `devicePolicies`, `reportDeviceStatus`, `document`, `retailShops`, authenticated DPC calls) through `withValidSession`, while keeping anonymous **token-backed** `sendHeartbeat` / `pollCommands` / `ackCommand` functional before customer login.
- **`CustomerActivity.kt` (`CustomerViewModel`):** Automatically calls `repository.restoreSession()` on startup and syncs cleanly after app/device restart.

## Remaining Live Checks (`SEC-03`)
- Live Supabase email reset delivery, expired magic-link redirect behavior, and multi-device session revocation on `zemqoiraiiuchmfukirf` remain pending owner-observed live staging test.
