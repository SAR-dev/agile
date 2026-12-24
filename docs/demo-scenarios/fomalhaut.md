# FOM — Fomalhaut (Kikuya Bisyodo warehouse management)

**Project**: key `FOM`, name `Fomalhaut`. 12 tickets, `FOM-1…12`.

## The story

Fomalhaut runs the Kikuya Bisyodo warehouse. Orders arrive from **LifeKarte** (members buying
cosmetics, hair care and beauty products); the team imports them, picks by zone, packs and hands
off to **Sagawa** or **Yamato** (COD orders default to Sagawa — 佐川代引き, LK-6). Receiving and
stock control keep the shelves honest.

State of play: **order import shipped** ("Order import" completed); the active sprint is
**picking and packing**, including a duplicated-import bug (COD partial payments) and a Yamato
integration break; **stock control** (levels, returns, receiving, expiry-based cycle counts) is
planned.

## Project shell

- **Labels**: `orders` (blue), `picking` (green), `packing` (amber), `stock` (purple), `regression` (teal)
- **Releases**: `Fomalhaut 3.0` (active, −21…+14)
- **Components**: `Fulfillment` (lead Yui), `Stock` (lead Kenji)
- **Sprints**:
  - `Order import` — completed, −40…−26 → FOM-2 (`completed`)
  - `Picking and packing` — active, −3…+11 → FOM-3, FOM-4, FOM-5, FOM-6, FOM-7
  - `Stock control` — planned, +11…+25 → FOM-9, FOM-10, FOM-11, FOM-12

## Tickets

### Epics

1. **FOM-1 — epic — "Order fulfillment from LifeKarte"** | in_progress | high | 13 | Yui | — | `orders` | −38d
   - info panel: "Every LifeKarte order becomes one warehouse job: import → pick → pack → hand off to Sagawa or Yamato."
   - table: `["Stage","Owner on shift"]` → import (night batch); picking (day shift, by zone); packing (day shift); hand-off (carrier pickup times).

2. **FOM-8 — epic — "Stock management"** | todo | medium | 8 | Kenji | — | `stock` | −22d
   - info panel: "Know what is on the shelf, when it expires, and when to reorder — cosmetics have short shelf lives."

### Order import (completed sprint)

3. **FOM-2 — story — "Import orders from LifeKarte"** | done | high | 5 | Yui | Order import | `orders` | −39d
   - info panel: "Orders are pulled from LifeKarte in a night batch; the import is idempotent — re-running it never creates duplicates."
   - table: `["LifeKarte field","Fomalhaut field"]` → order number → order ref; items + quantities → pick lines; payment (DGFT / 佐川代引き) → COD flag; carrier preference → carrier.
   - taskList: "Map LifeKarte fields" ✓, "Idempotent re-import" ✓, "Import log visible to ops" ✗

### Picking and packing (active sprint)

4. **FOM-3 — bug — "Re-import duplicates partially-paid COD orders"** | in_progress | highest | 2 | Kenji | Picking and packing | `orders`, `regression` | −11d | due **−3 (overdue)**
   - error panel: "A COD order that paid in two parts gets a new LifeKarte order number on the second payment — the import sees it as a new order and duplicates the pick."
   - para "Repro": 1. Member splits a COD payment. 2. LifeKarte tickets order #2 for the remainder. 3. Night import creates a second warehouse job; the same box is picked twice.
   - para "Expected": dedupe on the LifeKarte reservation id, not the order number.

5. **FOM-4 — story — "Picking lists grouped by zone"** | in_progress | medium | 3 | Yui | Picking and packing | `picking` | −9d
   - info panel: "One picker walks one zone; lists are grouped so nobody crosses the aisle twice."
   - table: `["Zone","Stocks"]` → A (cosmetics), B (hair care), C (beauty devices), D (returns/hold).

6. **FOM-5 — story — "Scan-based pick verification"** | todo | medium | 5 | Yui | Picking and packing | `picking` | −8d
   - note panel: "Scanner confirms item + bin at every pick; a mismatch blocks the pick instead of ending up in the box."
   - taskList: "Scan item barcode" ✗, "Scan bin location" ✗, "Block pick on mismatch" ✗

7. **FOM-6 — story — "Packing: Sagawa / Yamato carrier selection"** | in_progress | high | 3 | Yui | Picking and packing | `packing`, `orders` | −7d
   - info panel: "Packing prints the carrier label; the rules below decide the carrier."
   - table: `["Rule","Carrier"]` → 佐川代引き (COD) orders (Sagawa — default, LK-6); salon requests Yamato (Yamato); both available (cheapest service level).
   - para: cross-project — the COD default mirrors LK-6's fee table.

8. **FOM-7 — bug — "Yamato label print cuts off the tracking number"** | in_progress | high | 2 | Kenji | Picking and packing | `packing`, `regression` | −6d | due +2
   - warning panel: "The Yamato label template wraps the tracking number onto a second line that the printer clips — and the same broken Yamato branch omits the tracking field from the ship-out record. The sales side is missing Yamato rows too (ALT-5); the Yamato integration broke in two places."
   - para "Repro": pack a Yamato order, the printed label ends mid-number; the hand-off record has an empty tracking field.

### Stock control (planned sprint)

9. **FOM-9 — story — "Stock levels and reorder thresholds"** | todo | medium | 3 | Kenji | Stock control | `stock` | −5d
   - note panel: "Low-stock flags per SKU; cosmetics reorder before the shelf empties, not after."

10. **FOM-10 — bug — "Stock count discrepancy after returns"** | todo | high | 3 | Yui | Stock control | `stock`, `regression` | −5d
    - warning panel: "Returned opened cosmetics are logged as 'return received' but not written back to sellable stock — counts drift down week over week."
    - para "Repro": return a used shampoo, the receiving screen accepts it, stock count unchanged, sellable count unchanged.

11. **FOM-11 — story — "Receiving: match ASN to order"** | todo | medium | 5 | Yui | Stock control | `stock` | −4d
    - info panel: "Supplier deliveries carry an ASN; receiving matches line by line and flags over/short against the purchase order."

12. **FOM-12 — story — "Cycle counts for beauty products (expiry dates)"** | todo | low | 3 | Haruto | Stock control | `stock` | −3d
    - note panel: "Monthly cycle counts, FEFO (first-expiry-first-out) for beauty products; expired stock moves to zone D automatically."

## Comments

- **FOM-3** — root (Haruto, −7d, 👀): "The night import created a second job for a split COD order — we picked the same box twice. Elevated to highest."
  reply (Kenji, −6d): "We dedupe on the LifeKarte order number, but partial payments ticket a new number. Keying on the reservation id instead; backfilling the duplicates."
- **FOM-6** — root (Kenji, −3d): "COD defaults to Sagawa per the LK-6 fee table; Yamato only on salon request. Documented on the packing screen."
- **FOM-7** — root (Yui, −2d, 👍): "The tracking number wraps and gets clipped. Same Yamato branch also drops tracking from the hand-off feed — filed ALT-5 on the sales side."
  reply (Kenji, −2d): "One fix covers both symptoms: regenerate the Yamato label from the carrier API response instead of the local template."

## Checklists / worklogs / links / watchers

- Checklists: FOM-2 (Map LifeKarte fields ✓, Idempotent re-import ✓, Import log visible to ops ✗);
  FOM-5 (Scan item barcode ✗, Scan bin location ✗, Block pick on mismatch ✗).
- Worklogs: FOM-3 Kenji 150 min −1d "Tracing the duplicate import"; FOM-4 Yui 180 min −2d "Zone grouping";
  FOM-6 Yui 120 min −3d "Carrier rule table".
- Ticket links: `FOM-6 relates LK-6` (canonical id order at insert). `FOM-7 relates ALT-5` is defined once, on the
  ALT side, and inserted in the cross-project pass after all projects exist.
- Watchers: FOM-3 → Yui (manual) + Haruto (mentioned); FOM-7 → Yui (manual).
- Activity events (this run): FOM-3 status todo→in_progress (Kenji, −4d); FOM-7 priority → high (Yui, −2d);
  FOM-6 assignee → Yui (−3d).
- Notifications: assigned → Yui on FOM-3 (actor Kenji); mentioned → Haruto (actor Kenji, FOM-3);
  commented → Kenji (actor Yui, FOM-7).
