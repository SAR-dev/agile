# Demo data scenario — overview (workspace MASS)

Working scenario for generating the demo-profile seed data (`db/seed-demo.ts`).
One file per project: `lifekarte.md`, `altair.md`, `fomalhaut.md`, `kikuchat.md`.
This file fixes the shared facts every project file relies on. **If a project file and this
file disagree, this file wins — update both in the same change.**

## The story

Kikuya Bisyodo runs a salon retail business. Partner salons sell cosmetics, hair care and beauty
products to their members through **LifeKarte** (online storefront + member CRM, contracting via
CloudSign, payments via the DGFT online-payment service and Sagawa cash on delivery). Orders are
fulfilled from the Kikuya Bisyodo warehouse by **Fomalhaut** (order import from LifeKarte,
picking, packing, receiving, stock; ships via Sagawa and Yamato). Corporate-parent salon chains
use **Altair / AltairPOS** to see LifeKarte sales across their linked salons. Staff ask
**Kikuchat**, the company's internal AI agent (live, still in development), questions about all
of the above.

The last two months in this workspace: the onboarding revamp and the parent-sales view shipped
(completed sprints); the team is now in a "fix the hard parts" cycle — COD settlement rounding,
a stuck contract state, Yamato orders missing from the sales sync, duplicated order imports —
while loyalty features (purchase history, points on COD, coupons), warehouse stock control and
Kikuchat improvements queue up next.

## People (demo-profile display names)

| Seeded user | Email | Display name (demo profile) | Role in the story |
|---|---|---|---|
| owner | owner@example.test | Kenji Sato | Platform lead: payments, contracts, entity transitions, Altair access |
| member | member@example.test | Yui Tanaka | Backend: imports, sync, stock, onboarding flows |
| viewer | viewer@example.test | Haruto Suzuki | QA / product: writes bugs, comments, watches; assigned to small tasks |
| admin | admin@example.test | Aoi Takahashi | System admin only — **never appears on tickets** (no workspace membership) |

The names are set by the demo profile after the base seed (e2e/unit tests assert the base
"Demo Owner/…" names, so the base seed itself keeps those).

## Shared conventions

- **Workspace**: name `MASS`, slug `mass` (renamed by the demo profile from the base `demo`).
- **Ticket titles**: English, with Japanese proper nouns kept where they are the real term
  (特定商取引法に基づく表記, 法人親コード, 子コード, 佐川代引き, A法人→B法人).
- **Descriptions**: rich TipTap docs built from the `db/seed-demo.ts` builders — `richDoc`,
  `panel(kind, text)` (info/note/success/warning/error), `table(rows)` (first row = header),
  `taskList([[label, checked]])`, `linkEmbed(url, title, description)`, `para`. They must pass
  `lib/editor/validate-content.ts`.
- **Dates**: relative to seed time (the seed's `daysAgo`/`dayString`). Overdue = negative
  `dueInDays`.
- **Sprints**: each project gets one completed, one active, one planned (Kikuchat: two active-ish
  is fine if the story needs it). Epics are never placed in sprints.
- **Ranks**: generated sequentially (`ranks(n)`), never hand-typed.
- **Ids**: `seedId("<stable key>")` everywhere; stable keys are the ticket keys (`LK-5`),
  `<PROJ>:sprint:<name>`, `<PROJ>:label:<name>`, `<PROJ>:release:<name>`, `page:<SPACE>:<title>`,
  etc. (renaming a key changes the row id — fine on a fresh reseed, requires `pnpm demo:reset`).
- **Labels** must use the palette: `neutral`, `teal`, `blue`, `green`, `amber`, `red`, `purple`.
- **Cross-project threads** (keep these; they make the demo feel like one company):
  - LifeKarte COD → Fomalhaut packing/carrier labels,
  - LifeKarte entity transition (A→B) → AltairPOS login carry-over + notation fix,
  - Fomalhaut Yamato gap → AltairPOS "Yamato orders missing from sales sync".
- **Activity**: ticket events only for tickets this run inserted; a few notifications at the end.

## Base-fixture cleanup (demo profile only)

After `seedBase()` the demo profile removes the base fixture that doesn't belong in MASS:
project `DEMO` (and its tickets, comments, sprints, history, release, component, labels),
space `DOCS` (and its page/version/member/template/comment), the `Weekly sync` meeting (and
attendees/action item), and the base notification. Required for: exactly one workspace with
exactly the four projects. e2e is unaffected (it uses the base profile on its own database).

## Ticket counts

LK 18 · ALT 10 · FOM 12 · KIKU 8 = **48** (user asked for ~40; the four cross-project threads
and the "rich" requirement justify the small overshoot — trim from KIKU/FOM if it must be ≤40).
