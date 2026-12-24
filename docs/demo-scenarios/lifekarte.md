# LK — LifeKarte (salon storefront & member CRM)

**Project**: key `LK`, name `LifeKarte`. 18 tickets, `LK-1…18`.

## The story

LifeKarte is the online storefront where partner salons sell cosmetics, hair care and beauty
products to their members. A salon is contracted through **CloudSign** (estimate + contract
application form). Members pay with the **DGFT** online-payment service or with
**佐川代引き** (Sagawa cash on delivery); salons can suspend or cancel DGFT. The shopping page
carries the **特定商取引法に基づく表記** (Specified Commercial Transactions Act notation).
Salons keep member info, purchase history and sales performance, and configure points and
coupons. Salons can move between legal entities (A法人→B法人) while keeping their salon code, go
independent, or change the 法人親コード/子コード relationship, which changes operation
permissions.

State of play: the **onboarding revamp shipped** (sprint "Contract flow" completed); the team is
now in a **payment-reliability + entity-transition fix cycle** (sprint "Core fixes" active);
**loyalty features** (purchase history, points on COD, coupons, sales report) are planned.

## Project shell

- **Labels** (palette-checked): `onboarding` (blue), `payment` (green), `member` (purple),
  `entity-change` (red), `notation` (teal), `regression` (amber)
- **Releases**: `v2.4 Onboarding` (active, −21…+14), `v2.5 Loyalty` (planned, +14…+45)
- **Components**: `Storefront` (lead Kenji), `Payments` (lead Yui)
- **Sprints** (epics never in sprints):
  - `Contract flow` — completed, −47…−33 → LK-3, LK-4 (both `completed`)
  - `Core fixes` — active, −5…+9 → LK-5, LK-6, LK-7, LK-8, LK-9, LK-14, LK-15, LK-17
  - `Loyalty` — planned, +9…+23 → LK-11, LK-12, LK-13, LK-16, LK-18

## Tickets

Format: `KEY — type — "title" | status | priority | estimate | assignee | sprint | labels |
created | due | parent`. "Description content" lists the rich-doc blocks in order.

### Epics

1. **LK-1 — epic — "Salon onboarding revamp"** | in_progress | high | 21 | Yui | — | `onboarding` | −40d | —
   - success panel: "Goal: a salon can take its first order within two days of signing."
   - table: `["Step","Before","Now"]` → estimate + contract (CloudSign, manual follow-up / CloudSign e-sign, auto-activate); setup (5 manual steps / 2 guided steps); first listing (next business day / same day).
   - para: tracks the v2.4 Onboarding release.

2. **LK-2 — epic — "Payments and settlements"** | todo | medium | 13 | Kenji | — | `payment` | −35d | —
   - info panel: "DGFT online payments and Sagawa cash on delivery must settle cleanly — every yen a member pays has to match the settlement we receive."

3. **LK-10 — epic — "Member management and loyalty"** | todo | medium | 8 | Yui | — | `member` | −28d | —
   - info panel: "Members, purchase history, points and coupons — the reason a member keeps buying from their salon."

### Onboarding (children of LK-1)

4. **LK-3 — story — "CloudSign contract signing flow"** | done | medium | 5 | Yui | Contract flow | `onboarding` | −46d | parent LK-1
   - info panel: "The salon reviews the estimate and contract application, signs in CloudSign, and the account activates automatically."
   - table: `["Step","Actor"]` → estimate review (salon admin); contract application (salon admin); signature captured (CloudSign webhook); activation (ops automation).
   - taskList: "Webhook retry on 5xx" ✓, "Idempotent activation (duplicate webhooks)" ✓, "Notify ops when a signing fails" ✗

5. **LK-4 — story — "Estimate and contract application form"** | done | medium | 3 | Kenji | Contract flow | `onboarding` | −45d | parent LK-1
   - note panel: "One form carries the estimate line items and the contract application; the numbers shown at signing must be the numbers billed."
   - para: tax shown per line item, total recomputed server-side.

### Payments (children of LK-2)

6. **LK-5 — bug — "Contract stuck in 'agreed' state when the estimate changes"** | in_progress | highest | 2 | Kenji | Core fixes | `onboarding`, `regression` | −20d | due **−2 (overdue)** | parent LK-1
   - error panel: "If the estimate changes after the salon has signed, the contract stays 'agreed' but the signed copy is the old estimate."
   - para "Repro": 1. Salon signs estimate v1 via CloudSign. 2. Ops edits the estimate. 3. Contract state remains `agreed`; the portal shows estimate v2 while the signed PDF is v1.
   - para "Expected": the contract returns to `draft` (or the salon is asked to re-sign) whenever the signed estimate no longer matches.
   - linkEmbed: CloudSign webhook log (`https://example.test/webhooks/cloudsign` — "Webhook log, signing v1 accepted")

7. **LK-6 — story — "佐川代引き (Sagawa COD) orders"** | in_progress | high | 5 | Yui | Core fixes | `payment` | −18d | parent LK-2
   - info panel: "Members can pay on delivery via Sagawa. A COD fee of ¥330 is added per order."
   - table: `["Carrier","COD","COD fee"]` → Sagawa (yes, ¥330); Yamato (no, —).
   - taskList: "COD flag on the order" ✓, "COD total shown in cart and checkout" ✓, "Settlement import from the Sagawa feed" ✗

8. **LK-7 — bug — "COD settlement off by rounding on multi-item orders"** | in_progress | highest | 2 | Kenji | Core fixes | `payment`, `regression` | −12d | due **−2 (overdue)** | parent LK-2
   - warning panel: "Tax is rounded per line item, so the COD total we show differs from the Sagawa settlement by 1–2 yen on multi-item orders."
   - para "Repro": order of two ¥990 items and one ¥1,010 item, COD selected → checkout total ¥3,025, Sagawa settlement ¥3,024.
   - table: `["Item","Price","Tax (rounded)"]` → ¥990 / ¥81 / —; ¥990 / ¥81 / —; ¥1,010 / ¥92 / — (totals drift by ¥1).
   - linkEmbed: "COD rounding notes" (`https://example.test/notes/cod-rounding` — "Why per-line rounding drifted from the settlement")

9. **LK-8 — task — "DGFT suspension flow"** | todo | medium | 2 | Yui | Core fixes | `payment` | −10d | parent LK-2
   - note panel: "A salon can suspend DGFT (online payments) while keeping COD available; members should see a clear message at checkout."
   - taskList: "Block new DGFT charges" ✗, "Refund or reverse in-flight charges" ✗, "Notify ops on suspension" ✗

10. **LK-9 — story — "DGFT cancellation edge cases"** | todo | medium | 3 | Kenji | Core fixes | `payment` | −10d | parent LK-2
    - note panel: "Cancellation, unlike suspension, is final. In-flight refunds and member balances must be verified before it completes."
    - para: open question — do points earned on a cancelled payment's order survive? (linked to LK-12)

### Member & loyalty (children of LK-10)

11. **LK-11 — story — "Member purchase history"** | todo | medium | 5 | Yui | Loyalty | `member` | −15d | parent LK-10
    - info panel: "A member can see every past order: status, items, carrier and tracking number."
    - table: `["Column","Source"]` → order number (LifeKarte); items (cart snapshot); payment (DGFT / COD + settlement date); carrier + tracking (Fomalhaut handoff).

12. **LK-12 — story — "Points earning on COD orders"** | todo | medium | 3 | Kenji | Loyalty | `member`, `payment` | −15d | parent LK-10
    - warning panel: "Points are only awarded on online payments today; COD orders earn nothing until settlement clears."
    - taskList: "Award points when COD settlement confirms" ✗, "Per-order points cap" ✗

13. **LK-13 — story — "Coupon settings per salon"** | todo | low | 3 | Haruto | Loyalty | `member` | −14d | parent LK-10
    - note panel: "Each salon defines its own point and coupon settings; a corporate parent cannot override its child salons' settings."

### Entity transitions (standalone stories)

14. **LK-14 — story — "Entity move A法人 → B法人 (keep the salon code)"** | in_progress | high | 5 | Kenji | Core fixes | `entity-change` | −16d
    - info panel: "A salon can move to a new legal entity while keeping its salon code; members and history must follow."
    - table: `["Data","Carries over?"]` → salon code (yes); members (yes); purchase history (yes); DGFT contract (no — re-sign via CloudSign); AltairPOS login (yes — see ALT-7).

15. **LK-15 — story — "Change the 法人親コード / 子コード relationship"** | todo | medium | 3 | Yui | Core fixes | `entity-change` | −9d
    - note panel: "Changing which codes are parent and child changes who can operate which salons; AltairPOS visibility follows the new relationship (ALT)."

16. **LK-16 — task — "特定商取引法表記 on the shopping page"** | todo | low | 1 | Haruto | Loyalty | `notation` | −8d
    - note panel: "The shopping page shows the 特定商取引法に基づく表記: the responsible legal entity, contact, payment methods (incl. 佐川代引き) and delivery conditions."

17. **LK-17 — bug — "Shopping page notation shows the old legal entity after a transition"** | in_progress | high | 1 | Yui | Core fixes | `notation`, `entity-change` | −6d | due +3
    - warning panel: "After an A→B transition the notation can list the old entity for up to 24 hours — the page is cached."
    - para "Repro": move a salon to the new entity, open its shopping page, the notation still names the old entity. Expected: the notation follows the current entity immediately.

18. **LK-18 — task — "Sales performance report for salons"** | todo | medium | 3 | Kenji | Loyalty | `member` | −7d
    - note panel: "A salon sees monthly sales by product category: cosmetics, hair care, beauty."

## Comments

- **LK-5** — root (Haruto, −8d, 👀 reaction): "Reproduced on the staging salon — the signed PDF is v1, the portal shows v2."
  reply (Kenji, −7d): "The webhook marks the contract agreed before the estimate lock is checked. Adding a version check on the webhook path."
- **LK-7** — root (Yui, −5d, 👍): "Repro'd: 990×2 + 1010 with COD. Checkout shows 3,025, the Sagawa feed settles 3,024."
  reply (Kenji, −4d): "Rounding happens per line item in the cart; it should round once, at the total. Fixing in the settlement mapper."
- **LK-6** — root (Kenji, −3d): "Sagawa's feed includes the COD fee per order — confirming it matches our ¥330 exactly."
- **LK-14** — root (Haruto, −9d): "Do members follow the salon automatically, or do they re-register?"
  reply (Yui, −8d): "They follow. Only the DGFT contract needs re-signing (LK-14 table)."

## Checklists / worklogs / links / watchers

- Checklists: LK-3 (Estimate review ✓, CloudSign webhook retry ✓, Idempotent activation ✓, Notify ops on signing failure ✗);
  LK-6 (COD flag on order ✓, COD total in cart ✓, Settlement import from Sagawa feed ✗).
- Worklogs: LK-5 Kenji 150 min −1d "Tracing the contract state machine"; LK-7 Kenji 180 min −1d "Reproducing the COD rounding";
  LK-6 Yui 240 min −2d "Mapping the Sagawa settlement feed"; LK-14 Kenji 120 min −3d "Auditing what carries over".
- Ticket links: `LK-7 relates LK-12` (points on COD depend on correct settlement); `LK-17 relates LK-14` — always insert in canonical id order.
- Watchers: LK-5 → Yui (manual) + Haruto (mentioned); LK-7 → Yui (manual).
- Activity events (this run): LK-5 status todo→in_progress (Kenji, −6d); LK-17 status todo→in_progress (Yui, −2d);
  LK-14 assignee → Kenji (−3d); LK-6 worklog added (Yui, −2d).
- Notifications: assigned → Yui on LK-7 (actor Kenji); mentioned → Haruto (actor Yui, LK-5); commented → Yui (actor Kenji, LK-6).
