# 09 — Git event to automation

**Duration:** ~5 minutes · **Type:** Integration & automation life cycle · **Roles:** workspace owner

## The story

A pull request opens, CI fails and then passes, a webhook notification fires, an automation moves the ticket, and the operator inspects the delivery log and revokes a leaked read token.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`, project `DEMO`.
2. Create ticket `Export button misaligned` (Bug, To do).
3. Set up a GitHub (or generic HMAC) integration endpoint in Project settings → Integrations, and an outbound webhook + chat notification destination.

## Scene 1: Inbound PR and dev link (0:00–1:15)

**Screen:** Integrations → Delivery log; ticket detail.

**Do**
1. Send (or open) a PR whose branch/PR title references `DEMO-<key>`.
2. Show the verified delivery in **Recent deliveries** and the PR/branch **Dev links** section on the ticket.
3. Send the same delivery again and show idempotency: no duplicate link, no duplicate automation run.

**Say:** "Inbound events are signature-verified and idempotent. A PR references a ticket key and appears as a live dev link with its checks."

## Scene 2: CI results and checks (1:15–2:00)

**Screen:** Ticket dev links.

**Do**
1. Deliver a failing check run by commit SHA; show **Checks failed** on the link with the failing check named.
2. Deliver a passing result for that check; show the badge clears once every check passes.
3. Deliver a CI result before any PR exists and show it is not attached retroactively.

**Say:** "CI results match by commit SHA and are stored per check, so one remaining failure still reads 'Checks failed' until it passes or new commits arrive."

## Scene 3: Automation rules (2:00–3:15)

**Screen:** Workspace settings → Automations.

**Do**
1. Create a rule: when a ticket's status changes to **In progress**, post to the chat/webhook destination and set priority to **High**.
2. Move `Export button misaligned` to **In progress** and show the action fire, with the run recorded in **Automation runs**.
3. Trigger a scheduled rule manually from the runs list and show its cadence advances rather than back-filling missed runs.

**Say:** "Rules bind triggers, conditions and actions in one place, and every run is recorded so you can see what fired and why."

## Scene 4: Outbound webhook and delivery log (3:15–4:00)

**Screen:** Settings → Webhooks → Deliveries.

**Do**
1. Show a signed webhook delivery with `x-agile-event`, `x-agile-delivery`, `x-agile-signature`.
2. Simulate a failed endpoint and show the retry with the delivery log entry.
3. Show only the last 20 verified inbound deliveries are retained per endpoint.

**Say:** "Outbound deliveries are signed and logged, failed sends are retried, and inbound receipts are bounded so the database stays small."

## Scene 5: API tokens and unlinking (4:00–5:00)

**Screen:** Settings → API tokens; ticket dev links.

**Do**
1. Mint a **read-only** token; show the secret once and the SHA-256 hash stored.
2. Call `/api/v1` with it (GET works, PATCH returns 403); revoke it and show the next call fails.
3. Unlink the PR from the ticket and show `removed_at` is set: later events neither restore the link nor fire automations for it.

**Say:** "Tokens are workspace-scoped and re-checked against current membership on every request. Unlinking is permanent by design so stale events stay inert."

## Expected results

- Signature-verified inbound deliveries are idempotent; dev links and per-check CI results display on the ticket.
- Automation fires and records a run; manual run advances cadence.
- Outbound webhooks are signed with retry/log; API token scopes enforced and revocation immediate.
- Unlinked dev links never resurrect or trigger automations.

## Feature combinations exercised

Inbound webhooks & signature verification · dev links · CI check matching · automation rules & runs · outbound signed webhooks · chat notifications · REST API v1 tokens & scopes · delivery logs.
