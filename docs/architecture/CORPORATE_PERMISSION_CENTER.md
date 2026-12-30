# Corporate permission evidence center
The corporate asset detail tab **Permissions & policy** now separates company-managed capabilities, employee permissions/notice, and connectivity. The view uses the existing scoped `corporate_asset_details` response, with no new RPC, migration, command, credential, sensor access or permission grant.

The pure evidence model only accepts actual booleans. Unknown fields remain unknown. The capability-specific `verified_at` timestamp, not the heartbeat timestamp, determines freshness (30 minutes, consistent with the existing enterprise recovery view). Missing, invalid, or future timestamps, failed refreshes and released assignments cannot show current affirmative evidence. A reported capability, permission, or provider connection does not prove execution, consent or hardware-reset resistance.

Camera restriction, photos/media permission and employee consent are explicitly not reported by this capability response. The existing Company Recovery panel remains owner-scoped and separate; no activation behavior was changed. Do not add direct sensitive permission grants or imply consent from device policy. Employee-facing Android permission center and authenticated hardware acceptance are separate future work.

Local verification:
- `npm run typecheck`; `npm run build:demo`; `npm run lint:tokens`.
- `node --test tests/corporate-permission-evidence.test.ts`: strict evidence, timestamp boundary, mixed/missing fields, failed refresh and release.
- `node tests/corporate-permission-browser.mjs` (requires installed Playwright Chromium or `EMI_CHROMIUM_PATH`): actual asset details component, synthetic isolated HTTP fixture, fresh/stale/failed/released, mobile and desktop widths. No external network or command RPC. Not a real-device or production backend test.

No physical reset, FRP enablement, live device, client data, migration or deployment performed.

## Fleet workspace integration

The company owner now reaches the same permission evidence directly inside the existing Devices / fleet detail (including its mobile drawer), using **Review permissions**. The separate corporate detail component remains available; no command controls are added to the evidence view.

- Only show the review for a server-reported corporate management mode, owner-scoped authenticated workspace and selected asset. The data loader uses that workspace's existing authenticated client, not a new sign-in or privileged key. Request only listed capability columns with both company and asset filters, plus the existing owner-only recovery status RPC. Reject mismatched scope; return only readiness fields, never recovery account identifiers, coordinates, or employee data. Read-only RPC/data contracts remain PostgreSQL/PostgREST compatible.
- The fleet component and review state are scoped to the selected identity/company/role/branch and asset. Switching scope or closing the review discards its state and cancels in-flight reads. Refreshes are explicit or every 30 seconds while visible; unavailable reports fail closed independently. Neither a grant, reset-policy report nor heartbeat establishes hardware reset resistance.
- Local Chromium actual Devices component fixture: desktop and 375px mobile drawer, on-demand reads, delayed prior-company response, role and retail transitions, mismatched response, failed refresh and no mutation RPC; verified all requests limited to the synthetic loopback endpoint. The PGlite migration fixture verifies authenticated owner projection, foreign-company denial, AAL1 recovery denial and anonymous denial. No database migration or live backend was accessed.
