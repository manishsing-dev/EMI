# Feature status registry

| Capability | Status | Evidence or gate |
|---|---|---|
| Invitation ownership and statement retrieval | Implemented and integration verified locally | phone-auth.test.ts with PGlite |
| Android scan through live dashboard | Hardware testing required | Two authenticated staging identities needed |
| Enrollment and heartbeat | Partially implemented | Local RPC tests, live managed device pending |
| Push delivery | Configuration required | Android config present, dispatcher and delivery unverified |
| Camera and notifications | Permission required | OS runtime grants |
| Commercial locks | Intentionally disabled | Provider onboarding, legal approval and hardware verification required |
| Remote ring and location | Intentionally disabled | Consent and verified assistance flow absent |
| Stop ring and access restoration | Hardware testing required | Local stop and policy paths only |
| Settled and void release | Implemented and integration verified locally | Database fixtures only |
| Owner removal, credential retirement, uninstall | Hardware testing required | No managed test handset |
| Unified capability registry across clients | Partially implemented | Separate client and server guards remain |
| Reconciliation after reset | Hardware testing required | Missing check-ins alone cannot prove reset |
