# Corporate permission evidence center
The corporate asset detail tab **Permissions & policy** now separates company-managed capabilities, employee permissions/notice, and connectivity. The view uses the existing scoped `corporate_asset_details` response, with no new RPC, migration, command, credential, sensor access or permission grant.

The pure evidence model only accepts actual booleans. Unknown fields remain unknown. The capability-specific `verified_at` timestamp, not the heartbeat timestamp, determines freshness (30 minutes, consistent with the existing enterprise recovery view). Missing, invalid, or future timestamps, failed refreshes and released assignments cannot show current affirmative evidence. A reported capability, permission, or provider connection does not prove execution, consent or hardware-reset resistance.

Camera restriction, photos/media permission and employee consent are explicitly not reported by this capability response. The existing Company Recovery panel remains owner-scoped and separate; no activation behavior was changed. Do not add direct sensitive permission grants or imply consent from device policy. Employee-facing Android permission center and authenticated hardware acceptance are separate future work.

Local verification:
- `npm run typecheck`; `npm run build:demo`; `npm run lint:tokens`.
- `node --test tests/corporate-permission-evidence.test.ts`: strict evidence, timestamp boundary, mixed/missing fields, failed refresh and release.
- `node tests/corporate-permission-browser.mjs` (requires installed Playwright Chromium or `EMI_CHROMIUM_PATH`): actual asset details component, synthetic isolated HTTP fixture, fresh/stale/failed/released, mobile and desktop widths. No external network or command RPC. Not a real-device or production backend test.

No physical reset, FRP enablement, live device, client data, migration or deployment performed.
