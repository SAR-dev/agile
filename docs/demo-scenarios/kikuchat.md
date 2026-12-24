# KIKU — Kikuchat (internal AI agent)

**Project**: key `KIKU`, name `Kikuchat`. 8 tickets, `KIKU-1…8`.

## The story

Kikuchat is the internal AI agent of Kikuya Bisyodo — a general assistant staff use for company
questions: "How does 佐川代引き settlement work?", "What's the picking zone for hair care?",
"Which legal entity does salon X belong to now?". It is **live for all staff** (internal-only),
and development continues: conversation quality in Japanese/English, grounding on the company
knowledge base (the MASS Handbook wiki), guardrails, and a feedback loop.

State of play: the **internal pilot is done** (access control shipped); the active sprint is
**grounding and quality** — a stale-knowledge bug (overdue), JA/EN quality, RAG over the
handbook, PII guardrails; feedback + review cadence is planned.

## Project shell

- **Labels**: `agent` (blue), `knowledge-base` (teal), `access` (red), `quality` (purple), `ja-en` (green)
- **Releases**: `Kikuchat internal GA` (active, −28…+21)
- **Components**: `Agent` (lead Kenji), `Knowledge base` (lead Yui)
- **Sprints**:
  - `Internal pilot` — completed, −40…−26 → KIKU-4 (`completed`)
  - `Grounding and quality` — active, −5…+9 → KIKU-2, KIKU-3, KIKU-6, KIKU-8
  - `Rollout polish` — planned, +9…+23 → KIKU-7

## Tickets

### Epics

1. **KIKU-1 — epic — "Kikuchat rollout"** | in_progress | high | 8 | Kenji | — | `agent` | −42d
   - info panel: "Kikuchat is live for all staff; development continues in small sprints. No external access, ever."

2. **KIKU-5 — epic — "Grounding on the company knowledge base"** | in_progress | medium | 5 | Yui | — | `knowledge-base` | −30d
   - info panel: "Answers must come from the MASS Handbook and the company knowledge base — not the model's prior knowledge."
   - para: "If the handbook doesn't cover it, Kikuchat says so instead of guessing."

### Quality & grounding (active sprint)

3. **KIKU-2 — story — "Japanese/English conversation quality"** | in_progress | medium | 5 | Yui | Grounding and quality | `ja-en` | −18d
   - note panel: "Staff ask in Japanese and English; Kikuchat answers in the language asked, keeping business terms in Japanese."
   - taskList: "Answer in the language asked" ✓, "Keep business terms (特定商取引法, 法人親コード) untranslated" ✗, "Weekly JA/EN eval set" ✗

4. **KIKU-3 — bug — "Agent answers from the stale knowledge base after a doc update"** | in_progress | high | 2 | Kenji | Grounding and quality | `knowledge-base`, `quality` | −10d | due **−2 (overdue)**
   - warning panel: "After a handbook page is updated, Kikuchat keeps answering from the previous version until the nightly reindex — hours of stale answers."
   - para "Repro": 1. Update "LifeKarte onboarding (CloudSign)" in the MASS Handbook. 2. Ask Kikuchat about onboarding. 3. It recites the pre-revamp steps. Expected: fresh answers within minutes, or a visible "last synced" stamp.
   - linkEmbed: "Reindex schedule" (`https://example.test/notes/kikuchat-reindex` — "Nightly reindex, why, and the 15-minute batch proposal")

5. **KIKU-6 — story — "RAG retrieval over handbook pages"** | in_progress | medium | 5 | Yui | Grounding and quality | `knowledge-base` | −12d
   - info panel: "Retrieval searches the MASS Handbook pages and cites the page in the answer."
   - table: `["Source page","Answers about"]` → LifeKarte onboarding (CloudSign) (contracts, estimates); Payments and COD (佐川代引き, DGFT); Fomalhaut warehouse runbook (picking, packing, carriers); Legal entity transitions (A→B moves, 法人親コード).

6. **KIKU-8 — bug — "Guardrails: customer PII can leak into answers"** | in_progress | high | 3 | Kenji | Grounding and quality | `access`, `quality` | −8d | due +4
   - error panel: "If a member's email appears in an imported document, Kikuchat can repeat it in an answer."
   - para "Repro": ask about a COD order using a pasted order export; the answer echoes the member's email address.
   - taskList: "PII filter on retrieval" ✗, "PII filter on generation" ✗, "Log guardrail hits for review" ✗

### Rollout polish (planned sprint)

7. **KIKU-7 — story — "Feedback thumbs and weekly quality review"** | todo | low | 2 | Haruto | Rollout polish | `quality` | −4d
   - note panel: "Every answer gets 👍/👎; the team reviews the worst 20 of the week every Friday and files follow-ups here."

### Access (completed sprint)

8. **KIKU-4 — story — "Internal-only access control"** | done | medium | 3 | Haruto | Internal pilot | `access` | −39d
   - success panel: "Only staff accounts inside the company domain reach Kikuchat; nothing is exposed externally."
   - taskList: "Staff-domain SSO gate" ✓, "No public endpoint" ✓, "Audit log of sessions" ✓

## Comments

- **KIKU-3** — root (Yui, −6d, 👀): "The onboarding page was updated yesterday; Kikuchat still recites the pre-revamp steps. It's the nightly reindex."
  reply (Kenji, −5d): "Reindexing on every save is too heavy — going to 15-minute batches and stamping answers with 'last synced'."
- **KIKU-8** — root (Haruto, −3d, 👀): "Asked about a COD fee with a pasted order export — it echoed a member's email back. Blocking before the next all-staff push."
  reply (Yui, −2d): "Filtering on retrieval first, generation second; the log of hits feeds the Friday review (KIKU-7)."
- **KIKU-2** — root (Yui, −2d): "The eval set now has 40 JA/EN question pairs from real Friday review feedback."

## Checklists / worklogs / links / watchers

- Checklists: KIKU-4 (Staff-domain SSO gate ✓, No public endpoint ✓, Audit log of sessions ✓).
- Worklogs: KIKU-3 Kenji 150 min −1d "Reindex pipeline batching"; KIKU-2 Yui 120 min −2d "JA/EN eval set".
- Ticket links: none (the handbook connection lives in the wiki, not ticket links).
- Watchers: KIKU-3 → Yui (manual); KIKU-8 → Yui (manual) + Haruto (mentioned).
- Activity events (this run): KIKU-3 status todo→in_progress (Kenji, −6d); KIKU-8 priority → high (Haruto, −2d);
  KIKU-2 assignee → Yui (−2d).
- Notifications: assigned → Yui on KIKU-8 (actor Kenji); mentioned → Yui (actor Haruto, KIKU-8);
  commented → Kenji (actor Yui, KIKU-3).
