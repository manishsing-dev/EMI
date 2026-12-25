# Admin web design system

The admin and customer web surfaces share the SCSS token entry at
[`tokens.scss`](./tokens.scss). Import it before application styles.

## Token layers

- `tokens/_primitives.scss` contains raw palette, typography, spacing, radius,
  elevation, motion, and z-index values.
- `themes/_light.scss` and `themes/_dark.scss` map primitives to theme semantics.
- `tokens/_semantic.scss` exposes semantic and legacy-compatible aliases.
- `tokens/_components.scss` and `tokens/_density.scss` define reusable control,
  card, table, navigation, and density values.

Application styles should use semantic or component custom properties. Add raw
values only to the primitive layer and expose theme-dependent values through
semantic aliases.

## Shared components and responsive styles

Reusable React primitives are exported from [`index.ts`](./index.ts). Shared
component styles live in [`utilities/shared-components.scss`](./utilities/shared-components.scss);
application-wide legacy view normalization lives in
[`utilities/application.scss`](./utilities/application.scss). Use breakpoint
mixins from `tokens/_breakpoint-tools.scss` rather than adding independent
breakpoint maps.

Run `npm run lint:tokens` to check for hardcoded color literals in web source.
