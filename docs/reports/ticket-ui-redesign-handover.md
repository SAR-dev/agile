# Ticket panel and details redesign: remaining work

Base: `develop`. The redesign is implemented. The layout was checked by screenshot in the panel, on the details page, at phone width and in Japanese. Dark mode was not checked.

## 1. Apply the patch

```bash
git checkout develop && git pull
git apply --index ticket-ui-redesign.patch
pnpm install --frozen-lockfile
```

## 2. Still to check by eye

Dark mode, and wiki page comments, which share the icon-only buttons.

## 3. Finish testing

```bash
pnpm biome ci .
pnpm tsc --noEmit
pnpm test
pnpm e2e
```

Results so far (partial runs only). The full `pnpm test` was skipped. New tests in `tests/components/ticket-redesign.test.tsx` pass (6 of 6). E2E was not rerun after the last two small layout fixes.

- Component and i18n tests: 776 of 777 passed; the one failure expected the old "M to comment" hint. It was updated and that file passed. The whole set was not rerun after that.
- E2E, affected specs only: two tests failed once and passed on rerun (`E2` in `lifecycle/ticket.spec.ts`, and "shows each of Status, Assignee and Priority once" in `ticket-ui-fixes.spec.ts`). Watch these for flakiness.
- `ticket-sheet.spec.ts`, "closing the sheet keeps the board alive when the description holds a link embed" still fails. The cause is not confirmed. It may be the local production build blocking a loopback preview fetch. Run it on `develop` without the patch to compare.

## 4. Choices you may want to change

- Only start date, due date and component are hidden when empty.
- The panel always shows status, assignee, priority, estimate, sprint, release, type and labels.
- The parent shows as a "parent / ticket" line at the top and a row above Child tickets. It can be changed only on the full page.
- "View profile" is an icon beside the assignee, not a link on the avatar.
- Comment actions stay visible (dimmed on desktop) rather than appearing only on hover.
- The "(M)" placeholder also shows on phones.
