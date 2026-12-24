# Wiki space + meeting (demo profile)

## Wiki — space `HANDBOOK` "MASS Handbook"

Linked to the projects so it shows in their Docs group: `LK`, `FOM`, `KIKU` (fall back to `LK`
only if the schema allows a single project link). Space members: Kenji = `admin`, Yui = `edit`
(Haruto can read as a workspace member but has no space role).

| Page | Versions | Content |
|---|---|---|
| `MASS handbook` (root) | 2 | v1: plain intro. v2: heading "MASS handbook", `pageLink` to Payments and COD, `tocMacro`, `childPagesMacro`. |
| `LifeKarte onboarding (CloudSign)` | 2 | v1: short stub. v2: info panel (estimate + contract application → CloudSign signature → auto-activate), step table (Step/Actor), taskList (webhook retry ✓, idempotent activation ✓, notify ops on failure ✗), note pointing at LK-5 for the stuck-state bug. |
| `Payments and COD` | 1 | note panel: DGFT online payments + 佐川代引き. Table `["Payment","Fee","Settlement"]` → DGFT (—, T+2), Sagawa COD (¥330/order, on Sagawa feed). Warning: COD rounding on multi-item orders (LK-7). |
| `Legal entity transitions` | 1 | info panel: A法人 → B法人 keeps the salon code. Table `["Data","Carries over?"]` → salon code yes, members yes, DGFT contract no (re-sign), AltairPOS login yes. Note: 法人親コード/子コード changes alter operation permissions (LK-15). |
| `特定商取引法表記` | 1 | note panel: what the notation must show (responsible entity, contact, payment methods incl. 佐川代引き, delivery conditions). Warning: cached page can show the old entity up to 24 h after a move (LK-17); editable from AltairPOS settings (ALT-9). |
| `AltairPOS guide` | 1 | info panel: log in with the 法人親コード to see all linked salons' LifeKarte sales; 子コード sees its own salon. Table `["Login","Sees"]`. Note: logins carry over on transitions (ALT-7). |
| `Fomalhaut warehouse runbook` | 1 | Four task lists: Receiving (match ASN to order ✗, flag over/short ✗), Picking (lists by zone ✓, scan verification ✗), Packing (carrier rules table: COD→Sagawa default, Yamato on request; label from carrier API ✗), Stock (low-stock flags ✗, FEFO cycle counts ✗, expired → zone D ✗). |
| `Kikuchat status` (restricted) | 1 | Restricted: `pagePermissions` view for Kenji and Yui only. Content: success panel "Live for all staff, internal-only", table `["Area","State"]` → JA/EN quality (in progress), KB grounding (15-min reindex in progress), PII guardrails (in progress), feedback review (planned). |

Extras (mirror the old ENG space shapes):

- **Backlinks**: root → `LifeKarte onboarding (CloudSign)`, root → `Fomalhaut warehouse runbook`.
- **Stars**: Kenji stars the root.
- **Page comments**: on `Payments and COD` (Yui, −4d): "COD fee updated to ¥330 after the Sagawa contract renewal."
- **Page ticket refs**: root → `LK-5`; `LifeKarte onboarding (CloudSign)` → `LK-14`.
- **Page templates**: none (the base "Demo template" is removed with the DOCS space).

## Meeting — "MASS weekly"

- Agenda page: `MASS handbook` (root). Cadence: weekly, Mondays 10:00.
- Attendees: Kenji Sato, Yui Tanaka.
- Action items (ranked, `ranks(2)`):
  1. "Trace the COD settlement drift" — assignee Kenji (ties to LK-7).
  2. "Review the child-code access fix" — assignee Yui (ties to ALT-3).

## Demo-profile base cleanup (reminder)

In the demo profile, after `seedBase()`: rename workspace → `MASS`/`mass`; rename user display
names (Kenji Sato / Yui Tanaka / Haruto Suzuki / Aoi Takahashi); delete the base fixture —
project `DEMO` tree, space `DOCS` tree (incl. "Demo template" and its page comment), the
`Weekly sync` meeting (attendees + action item), and the base notification — in FK-safe order.
Base profile stays byte-for-byte untouched.
