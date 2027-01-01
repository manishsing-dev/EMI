# Hosted browser client lifecycle

`admin-web/src/shared/lib/hosted.ts` creates one Supabase staff client per browser runtime for the resolved origin/public-key pair. Every hosted route shares that client, including auth, platform administration, corporate workspace reports and enrollment setup. Demo and unconfigured builds still receive `null`. If the verified backend identity somehow changes in the same runtime, connection fails closed until a newly configured page is loaded; the existing auth storage key is never reused by a second backend client in that runtime. The static Vite profile, auth options, server policies, and scope-sensitive response projections are unchanged.

This removes repeated GoTrue client construction and avoids changing client identity on parent renders. Explicit refreshes, company and revision changes remain normal request boundaries. It does not make tenant or role checks client-enforced, change production configuration, or grant new access.

Local regression from a clean checkout (no `.env`):

```sh
npm test
npm run lint
npm run test:corporate:browser
```

The focused `tests/corporate-hosted-client-browser.mjs` test uses the real Vite/React/Supabase client with synthetic loopback interception. It verifies that wizard form edits and parent renders do not refetch, company/platform reports retain identity until an explicit refresh, and no duplicate auth client warning, writes, or outbound traffic occur. `EMI_CHROMIUM_PATH` may point to an existing local Chromium binary. This is not a hosted auth, employee or real device acceptance test.
