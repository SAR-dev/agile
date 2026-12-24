# ALT — Altair / AltairPOS (sales visibility for salon chains)

**Project**: key `ALT`, name `Altair / AltairPOS`. 10 tickets, `ALT-1…10`.

## The story

AltairPOS is the management tool for corporate-parent salon chains. A **法人親コード** (corporate
parent code, e.g. salon A) logs in and sees LifeKarte sales for **all linked salons** (parent A
plus children B and C); a **子コード** (child code) sees only its own salon. It also carries the
設定 for the 特定商取引法に基づく表記, and logins/registrations must carry over when a salon
changes legal entity or goes independent (threaded with LK-14/LK-17).

State of play: the **parent-sales view shipped** ("Sales visibility" completed); the active
sprint is **access control and sync reliability** — a child-code access leak and a Yamato gap in
the sales feed; entity-transition carry-over and the notation settings queue next.

## Project shell

- **Labels**: `pos` (blue), `sales` (green), `access` (purple), `transition` (red), `notation` (teal), `regression` (amber)
- **Releases**: `AltairPOS 2.0` (active, −14…+21)
- **Components**: `Sales sync` (lead Yui), `Access` (lead Kenji)
- **Sprints**:
  - `Sales visibility` — completed, −49…−35 → ALT-2, ALT-10 (both `completed`)
  - `Access control` — active, −4…+10 → ALT-3, ALT-4, ALT-5, ALT-7
  - `Transition and settings` — planned, +10…+24 → ALT-8, ALT-9

## Tickets

### Epics

1. **ALT-1 — epic — "AltairPOS sales visibility"** | in_progress | high | 13 | Kenji | — | `sales` | −45d
   - info panel: "A chain sees LifeKarte sales across its whole salon network from one login."
   - table: `["Login","Sees"]` → 法人親コード (all linked salons); 子コード (own salon only).

2. **ALT-6 — epic — "Entity transition support"** | todo | medium | 8 | Yui | — | `transition` | −25d
   - info panel: "AltairPOS logins and registrations carry over when a salon changes entity or goes independent."
   - para: pairs with LK-14 (the LifeKarte side of the move).

### Sales visibility (ALT-1 scope)

3. **ALT-2 — story — "Parent code sees all linked salon sales"** | done | high | 5 | Kenji | Sales visibility | `sales`, `pos` | −48d
   - info panel: "Salon A is parent of B and C: logging in with A shows A+B+C sales, with a per-salon breakdown."
   - taskList: "Join on 法人親コード" ✓, "Per-salon breakdown" ✓, "Drill down to an individual order" ✗

4. **ALT-10 — story — "Dashboard: sales by salon and carrier"** | done | medium | 3 | Yui | Sales visibility | `sales` | −44d
   - info panel: "One screen: revenue per salon, split by online (DGFT) and 佐川代引き, and by carrier (Sagawa / Yamato)."
   - table: `["Row","Columns"]` → per salon (online, COD, total, carrier mix).

### Access control & sync (active sprint)

5. **ALT-3 — bug — "Child code can see sibling salon sales"** | in_progress | highest | 2 | Kenji | Access control | `access`, `pos` | −9d | due **−1 (overdue)**
   - error panel: "A child code's sales breakdown is missing its child-code filter — it shows sibling salons' sales."
   - para "Repro": 1. Log in as child code B. 2. Open Sales → Breakdown. 3. Rows for A and C appear. Expected: B only.
   - linkEmbed: "Access review notes" (`https://example.test/notes/altair-access` — "Where the filter is missing")

6. **ALT-4 — story — "Sales sync from LifeKarte"** | in_progress | high | 5 | Yui | Access control | `sales` | −12d
   - note panel: "Sales arrive in 15-minute batches from LifeKarte; COD orders sync when their settlement clears."
   - table: `["Source","Sync"]` → DGFT online orders (15-min batch); COD orders (on Sagawa settlement).
   - para: cross-project — the same feed Fomalhaut's Yamato gap hits (FOM-7 / ALT-5).

7. **ALT-5 — bug — "Yamato-shipped orders missing from the sales sync"** | todo | high | 2 | Yui | Access control | `sales`, `regression` | −7d
   - warning panel: "The LifeKarte feed field for Yamato shipments changed; the sync silently drops those orders."
   - para "Repro": place a Yamato-shipped order in LifeKarte, wait one sync cycle, the order is absent from AltairPOS.
   - para: cross-project — same root cause family as FOM-7 (Yamato label/tracking), filed on both sides.

8. **ALT-7 — story — "Carry over AltairPOS login on entity transition"** | in_progress | medium | 3 | Kenji | Access control | `transition` | −10d
   - note panel: "After an A→B legal-entity move, the salon's existing AltairPOS login must keep working under the new entity; the salon code is unchanged."
   - table: `["Item","Behavior"]` → login (carries over); registration info (carries over); 法人親コード/子コード relationship (re-verified after move).

### Transition and settings (planned sprint)

9. **ALT-8 — story — "Registration carry-over on independence"** | todo | medium | 3 | Yui | Transition and settings | `transition` | −6d
   - note panel: "When a child salon goes independent (leaves the parent), its registration carries over and its visibility narrows to its own salon."

10. **ALT-9 — story — "Edit 特定商取引法表記 from AltairPOS settings"** | todo | low | 2 | Haruto | Transition and settings | `notation`, `pos` | −5d
    - note panel: "Salons edit the 特定商取引法に基づく表記 from AltairPOS settings; changes must reach the LifeKarte shopping page (LK-16/LK-17) without the 24-hour cache lag."

## Comments

- **ALT-3** — root (Haruto, −6d, 👀): "Logged in as child B on staging — A's and C's rows are in the breakdown. This is a data leak, elevating to highest."
  reply (Kenji, −5d): "Confirmed: the breakdown query joins the salon tree but only applies the parent filter. Fix scopes it to the logged-in code's own subtree."
- **ALT-5** — root (Yui, −4d): "The feed renamed the carrier field for Yamato rows; we key on the old name. Dropped rows, not corrupted rows — safe to backfill."
- **ALT-7** — root (Kenji, −7d): "Waiting on the LK-14 move script before I can test carry-over end to end."

## Checklists / worklogs / links / watchers

- Checklist: ALT-2 (Join on 法人親コード ✓, Per-salon breakdown ✓, Drill down to order ✗).
- Worklogs: ALT-3 Kenji 120 min −1d "Fixing the breakdown scoping"; ALT-4 Yui 200 min −2d "Sync batch hardening";
  ALT-7 Kenji 90 min −4d "Mapping login carry-over".
- Ticket links: `ALT-7 relates LK-14`; `ALT-5 relates FOM-7` — canonical id order at insert.
- Watchers: ALT-3 → Yui (manual) + Haruto (mentioned).
- Activity events (this run): ALT-3 status todo→in_progress (Kenji, −5d); ALT-5 priority → high (Yui, −4d);
  ALT-7 assignee → Kenji (−4d).
- Notifications: assigned → Yui on ALT-5 (actor Kenji); mentioned → Haruto (actor Kenji, ALT-3);
  commented → Kenji (actor Yui, ALT-7).
