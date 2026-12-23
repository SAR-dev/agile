# Automation improvement plan

Plan for closing the main gaps between Agile's automations and Jira's. It is based on reading `develop`; nothing here is built yet. Sizes are relative (S, M, L), not time estimates.

## 1. Where we are

| Area | Today |
|---|---|
| Engine | `lib/automations/engine.ts`. Rules run as their creator. Actions never trigger other rules. |
| Triggers | `issue.created`, `issue.status_changed`, `issue.assigned`, `due_date_approaching`, `schedule`, `manual`, five `pr.*`, `webhook.received` |
| Conditions | Flat list, all must match. `eq`, `neq`, `contains`, `before`, `after` |
| Actions | `set_status`, `set_field`, `assign`, `add_comment`, `call_webhook`, `complete_children`, `rollup_estimate`, `create_from_template` |
| Storage | `automation_rules`, `automation_runs`, `automation_rule_fires` |
| UI | Workspace settings, owners only. Rules can be created, enabled, disabled and deleted, but not edited. |

## 2. Goals and non-goals

**Goals:** make existing rules easy to maintain, cover the most common team workflows, and add logic without breaking stored rules.

**Not planned here:** chaining (far future, see section 10), email from rules, Vercel schedule frequency (testing only), a JQL-style lookup inside rules, a visual flowchart editor, marketplace-style third-party actions, and sprint or version actions.

## 3. Principles

1. **Existing rules keep working.** New JSON shapes are additions; a flat condition list still means AND.
2. **Same validation as manual edits.** Actions go through the existing services with a permission context.
3. **No loops.** Rule actions never trigger other rules, as today.
4. **Never fail silently.** Every run, skipped branch and failed action appears in run history.
5. **One engine.** `worker.js` keeps calling the app's job routes. If condition logic changes, check the note in `evaluate.ts` about the worker mirroring it.

## 4. Phases

### Phase 1: Edit rules and clean up the builder (M)

No schema change. `updateRuleAction` and `updateRule` already accept name, trigger, conditions and actions.

- Add **Edit** on each rule row, reusing the create form, with Save and Cancel.
- Add **Duplicate**, which fills the create form from an existing rule.
- Show translated trigger names instead of `issue.status_changed`.
- Fix the two condition options both labelled "Status" (`status` and `category`).
- Offer custom fields in the condition list (the engine already reads `custom:<key>`).
- Replace free-text assignee, sprint, release and component values with pickers.
- Split `automations-client.tsx` (458 lines) into list, form and history files before it passes the 500-line health limit.

**Care needed:** the form must round-trip everything it loads. A condition or action it cannot display (for example `create_from_template` or a webhook payload) must be preserved on save, or editing must be blocked for that rule.

**Done when:** every recipe can be saved, reopened and saved again with identical JSON.

### Phase 2: More triggers (M)

| Trigger | Where it fires |
|---|---|
| `issue.field_changed` | `lib/issues/update.ts`, next to the existing `fireIssueUpdated` call |
| `comment.added` | `fireCommentAdded` in `triggers.ts`, which today only emits a webhook |
| `issue.linked` | The issue link service |

- `issue.field_changed` takes a field choice (title, priority, estimate, due date, labels and so on). Pass the list of changed fields from `update()`.
- `comment.added` adds conditions on comment author and text.
- A migration must update the trigger check constraints on **both** `automation_rules` and `automation_runs`.
- Label add and remove have their own functions in `update.ts`; confirm they reach the trigger.

**Done when:** editing a subtask estimate can run the estimate rollup, and a rule's own comment does not fire `comment.added` again.

### Phase 3: More actions (L)

| Action | Notes |
|---|---|
| `create_issue` | Type, title, description, priority, assignee. Option to create as a subtask of the trigger issue. |
| `add_label`, `remove_label` | Use `addLabel` and `removeLabel`. |
| `set_field` extensions | Title, description, start date, estimate. |
| `notify` | In-app only, no email. To reporter, assignee, watchers or a chosen person, via `notifyUser`. Needs a new notification type that is excluded from immediate emails and digests. |
| `send_chat_message` | Reuse the existing Slack, Discord and Teams integrations. |
| `link_issue` | Link the new or trigger issue to another. |

Recipients of `notify` must be filtered to people who can view the issue, so a rule cannot leak restricted titles.

Issues created by rules do not trigger other rules.

**Done when:** "when a story is created, create three subtasks and notify the assignee" works end to end.

### Phase 4: Placeholders (S to M)

- Support a fixed list: `{{issue.key}}`, `{{issue.title}}`, `{{issue.status}}`, `{{issue.priority}}`, `{{reporter.name}}`, `{{assignee.name}}`, `{{actor.name}}`, `{{today}}`.
- Apply to comment bodies, new issue titles and descriptions, notification text and chat messages.
- Plain lookup only: no expressions or code evaluation. Reject unknown placeholders when the rule is saved.
- Escape values for the destination (editor content, chat markup).
- Add an insert menu and a preview to the form.

### Phase 5: OR, if/else and related issues (L)

Proposed JSON, stored in the existing `jsonb` arrays:

```json
{
  "conditions": [
    { "any": [
      { "field": "priority", "op": "eq", "value": "highest" },
      { "field": "label", "op": "eq", "value": "urgent" }
    ] }
  ],
  "actions": [
    { "type": "if",
      "conditions": [{ "field": "type", "op": "eq", "value": "bug" }],
      "then": [{ "type": "add_comment", "body": "Please triage." }],
      "else": [] },
    { "type": "for_each",
      "target": "subtasks",
      "actions": [{ "type": "set_status", "status": "done" }] }
  ]
}
```

- `target` is one of `subtasks`, `parent`, `linked`.
- Limit nesting to 2 levels and `for_each` to 100 issues per run; record when the limit is hit.
- Keep the 20-item limits, counted across nested entries.
- Update `normalizeConditions`, `normalizeActions`, `matchesConditions`, dry run and the run history view.
- Keep `complete_children` working for stored rules.

### Phase 6: Scope, actor and scheduled rules (L)

**Project rules**
- Add nullable `project_id` to `automation_rules`; empty means workspace-wide.
- Managing rules stays owner-only (`workspace:manage`), as today. `project_id` only limits where a rule runs.

**Rule actor**
- Add nullable `actor_id`, falling back to `created_by`.
- Only workspace owners may choose another person, because it lends that person's permissions. Audit-log the change.
- Disable a rule with a visible reason when its actor loses access.

**Scheduled rules on existing issues**
- Allow a schedule to select issues by conditions and act on each, with a cap per run.
- Reuse the claim-first pattern in `schedule.ts` to prevent double runs.

## 5. Testing

- Unit tests for condition groups, placeholders and validation.
- Service tests in `tests/automations/` for each new trigger and action, including permission failures.
- Loop tests: confirm that changes made by a rule trigger no other rule.
- Compatibility test: every current recipe and stored JSON shape still validates and runs.
- One browser test for create, edit and run.

## 6. Every phase also needs

- English and Japanese messages
- `docs/user-guide.md` (its automations section is already behind the code: it lists only four triggers)
- Mock API updates where shapes change, as `AGENTS.md` requires
- A migration where the schema or a check constraint changes

## 7. Risks

| Risk | Mitigation |
|---|---|
| Rule loops | No chaining: keep the existing depth guard |
| Slow saves when many rules run during the request | Measure in Phase 3; move execution to the job queue if needed. |
| Permission escalation through actor choice | Owner-only, audit-logged |
| Editing loses hidden rule data | Round-trip tests in Phase 1 |

## 8. Decisions

| Question | Decision |
|---|---|
| Who manages rules? | Owners only, as implemented today |
| Does `notify` send email? | No, in-app only |
| Vercel schedule frequency | Ignored, Vercel is for testing only |
| Chaining | Far future, not needed now (section 10) |

## 9. Suggested order

Phase 1, then 2, 3 and 4 as the useful core. Do 5 and 6 once people are actually hitting those limits.

## 10. Far future: chaining (not scheduled)

Not needed now, and no earlier phase depends on it.

**What it would add:** a change made by one rule could trigger another. For example, "PR merged → Done" on an epic could then run "epic Done → complete subtasks".

**Until then:** put both actions in one rule.

**Revisit when:** people keep copying the same actions into several rules.

**If built:**
- Add a per-rule "allow other rules to trigger this rule" setting, off by default.
- Replace the yes/no depth guard in `engine.ts` with a counter capped at 3.
- Never run the same rule twice on one issue in a chain.
- Record the chain, and any stop at the cap, in run history.
- Test self-triggering comments, two rules flipping a status, and parent and child cascades.
