## What and why

<!-- One or two sentences. Link the ticket key if there is one. -->

## Checks

- [ ] `pnpm biome ci .`, `pnpm tsc --noEmit` and `pnpm test` pass (and `pnpm e2e` if a user flow changed)
- [ ] `node scripts/check-health.mjs` passes (no file got longer, no new `console.log`, raw colour or `any`)

## Golden rules (tick or write "n/a")

- [ ] Tenant queries are scoped by workspace and authorized with `can()`; ids from the client are not trusted
- [ ] Input is validated with Zod at the boundary
- [ ] Visible strings go through `next-intl`; `messages/en.json` and `messages/ja.json` changed together
- [ ] Design tokens only, with light and dark values (no `dark:` classes, no `.dark` block, no raw hex)
- [ ] No secrets, codes or tokens are logged or committed
- [ ] Migrations are generated, not edited, and a human has reviewed them

## Keep in step

- [ ] Docs updated if code and docs disagreed (`docs/`, `README.md`)
- [ ] Mock API updated if a route, shape or enum changed (see the mock list in `AGENTS.md`)
- [ ] Auth, permissions or admin change: manual security review requested
