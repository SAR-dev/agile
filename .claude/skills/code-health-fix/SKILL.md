---

name: code-health-fix
description: Manually run, installs and applies the standing code-health improvements for the lightweight Jira + wiki project (guardrails, helpers, docs), and fixes the debt those checks detect, on a branch, one commit per upgrade. Use this skill when the user asks to apply, install, set up or run the code-health fixes or upgrades, add guardrails or ratchets, enforce the conventions automatically, or make the code easier to debug or maintain at the project level. For auditing and refactoring one area of the code, use `code-health` instead. Never run on a schedule; only when the user asks.
---

# Code health fix

`code-health` audits and tidies one area of the code. This skill installs the **standing improvements** around it: checks that keep debt from growing, helpers that remove repeated boilerplate, and docs that make problems easier to trace. It works on a branch and commits each upgrade separately, so the user reviews commits, not a generated patch.

Read `project-conventions` and the golden rules in `CLAUDE.md` first. Next.js here differs from older versions: before changing anything that touches `"use server"` files, check `node_modules/next/dist/docs/`.

Templates live in `references/` next to this file. They were tested against this repository (Biome 2.6.10, Next, Vitest with real Postgres), so copy them rather than rewriting them.

## Ground rules

1. **Manual only.** Run when the user asks. Do not add schedules, bots that open tickets, or anything that runs this skill by itself.
2. **One upgrade per commit,** conventional commits, so the user can drop any one of them from the branch.
3. **Idempotent.** Every upgrade has a precheck. If it is already done, say so and skip it; never apply it twice.
4. **Behaviour does not change** for users. These upgrades add checks, helpers, logging context and docs.
5. **Ask before** adding a dependency, changing the schema, converting more than the proof-of-concept actions file, or touching `db/migrations/`. Items in "Propose only" are never implemented here.
6. **Verify each upgrade** before committing. If its verification fails and the cause is not obvious, undo that upgrade (restore tracked files, delete files you added), record it as skipped with the reason, and move on.
7. **Never rewrite the commits by hand afterwards.** What the user reviews on the branch is what was tested.

## Run procedure

1. **Preconditions.** Working tree clean, on `develop`, `pnpm install` done, test database up (`bash scripts/stack.sh dev up`). If the tree is dirty, stop and ask.
2. **Branch.** `git switch -c chore/code-health-fix-$(date +%F)`. Remember the base: `BASE=$(git merge-base HEAD develop)`.
3. **Baseline.** All three must pass before you change anything:

   ```bash
   pnpm biome ci .
   pnpm exec next typegen && pnpm tsc --noEmit
   pnpm vitest run
   ```

   If the test database is not available, say so now. Upgrades are then reported as "tests not run", never as verified.
4. **Choose upgrades.** Show the table below and ask which to apply. If the user said "all" or "the recommended set", use U1 to U7. Run each upgrade's precheck first.
5. **Apply, verify, commit,** one upgrade at a time, in ID order.
6. **Final check,** then hand the branch back (see "Finish").

## Upgrades

| ID  | Upgrade                                                                                                  | Risk   | Ask first?                                         |
| --- | -------------------------------------------------------------------------------------------------------- | ------ | -------------------------------------------------- |
| U1  | Health ratchet (file size, `console.log`, raw hex, `any`) and a fix pass over its findings               | low    | no                                                 |
| U2  | Import-direction rules in Biome (`lib` never imports `app`/`components`; client code never imports `db`) | low    | no                                                 |
| U3  | `defineAction` helper, log context for failed actions, convert `app/actions/comments.ts`                 | medium | no for the helper and one file; yes for more files |
| U4  | Claude Code hook that formats and lints every edited file                                                | low    | tell the user it is shared project config          |
| U5  | Log failed background jobs with queue name and job ids                                                   | low    | no                                                 |
| U6  | Pull request template with the golden rules                                                              | low    | no                                                 |
| U7  | "Debugging" section in `docs/runbook.md`                                                                 | low    | no                                                 |
| U8  | Dependabot config, weekly and grouped                                                                    | low    | yes (changes repository workflow)                  |

### U1. Health ratchet

**Precheck:** `scripts/check-health.mjs` exists and `scripts/health-baseline.json` exists, so skip.

**Steps**

1. Copy `references/check-health.mjs` to `scripts/check-health.mjs`.
2. `node scripts/check-health.mjs --update` writes the first baseline (today's debt is allowed; new debt is not).
3. Add `"health": "node scripts/check-health.mjs"` to `package.json` scripts.
4. In `.github/workflows/ci.yml`, in the `static` job, add a step after the migration manifest check: `name: Check code health ratchet`, `run: node scripts/check-health.mjs`. Add no new actions.
5. Add `node scripts/check-health.mjs` to the checks list in `CONTRIBUTING.md` ("Before you open a PR").
6. `pnpm biome check --write scripts .github` (the baseline JSON and script are linted by CI).
7. **Fix what it reports.** Run `node scripts/check-health.mjs` and clear the findings it lists, one category at a time, in behaviour-preserving commits:
   - `console.log/debug` → the pino `logger` (or delete the stray call).
   - raw hex colours → the matching design token (see `design-system`; no raw hex in components).
   - `any` → `unknown` and narrow it, or the real type.
   - a file over the size limit → split it along an existing seam (extract a helper, move one section to its own module, keep the original file as the public barrel so no caller changes). This is normal work, not a last resort: one file per commit, run that file's tests after each split, and only leave a file unsplit when it has no safe seam (say which file and why in the report).
     After each category: `pnpm biome ci .`, `pnpm tsc --noEmit`, the relevant tests, commit, then `node scripts/check-health.mjs --update` and commit the lowered baseline with it.
8. Report the counts fixed per category and anything left.

**Verify**

- `node scripts/check-health.mjs` passes, and its baseline is lower than the first one after the fix pass.
- Append `console.log("x");` to any `lib/` file: it must fail naming that file. Revert.
- `pnpm biome ci .` passes.

**Commits:** `chore(health): add a ratchet for file size, console.log, raw hex and any`, then one `fix(health): ...` per category fixed (or one combined `fix(health): clear the ratchet findings` when they are tiny).

After any later cleanup pass that reduces debt, run `node scripts/check-health.mjs --update` and commit the lower baseline. `--update` refuses to raise numbers unless `--allow-increase` is passed, and then a human must read the baseline diff.

### U2. Import-direction rules

**Precheck:** `biome.json` already has `noRestrictedImports` under `overrides`, so skip.

**Steps**

1. Merge the `overrides` array from `references/biome-layers.json` into `biome.json`.
2. Regenerate the allowlist (the third override) instead of trusting the snapshot, which came from `develop` at `00651f5`: temporarily remove the third override, run `pnpm biome lint --only=style/noRestrictedImports --reporter=summary`, and list the offending files as that override's `includes`. Every listed file is existing debt to shrink later, not a licence to add more.
3. `pnpm biome check --write biome.json`.
4. Add one line to the "Folder layout" section of the `project-conventions` skill: dependencies point downwards (`app` to `components` to `lib` to `db`); `lib/` does not import `app/` or `components/`.

**Verify**

- `pnpm biome ci .` passes.
- A scratch file `lib/zz.ts` containing `import { Button } from "@/components/ui/button";` must fail the rule. Delete it.

**Commit:** `chore(lint): enforce import direction between app, components, lib and db`

### U3. `defineAction`, failure context, one converted file

`app/actions/_result.ts` already has `runAction`, which maps errors centrally. What is missing is the repeated `parse, requireCtx, assertCan` sequence (about 200 actions) and any context in the log when an action fails unexpectedly. This upgrade adds both without replacing `runAction`.

**Precheck:** `app/actions/_define.ts` exists, so skip.

**Steps**

1. In `app/actions/_result.ts`, add the type and the optional parameter, and include the meta in the existing error log:

   ```ts
   /** Who and what an action was doing, filled in as it runs, so an unexpected failure can be traced. */
   export type ActionMeta = { action: string; userId?: string; workspaceId?: string };

   export async function runAction<T>(fn: () => Promise<T>, meta?: ActionMeta): Promise<ActionResult<T>> {
     // ...unchanged...
     logger.error({ err: error, ...meta }, "Unexpected server action failure");
   ```
2. Copy `references/define-action.ts` to `app/actions/_define.ts`.
3. Convert `app/actions/comments.ts` to `export const fooAction = defineAction({ name, schema, workspaceId, authorize, run })`. Rules:
   - Keep every exported name and the `(input: unknown) => Promise<ActionResult<T>>` shape, because client components import them.
   - Keep the order: parse, session, authorize, work. Revalidation and transactions stay inside `run`.
   - `authorize` is required. Use the same `assertCan(...)` call the action had. Use `signedInOnly` only for actions that never authorized because they touch the caller's own data, and say so in the commit body.
   - If an action has no visible authorization and you cannot find where it happens, do not convert it. List it in the report as a security review item.
4. Do not convert other files without asking. When the user agrees, convert one file per commit, always one that has tests under `tests/`.

**Verify**

- `pnpm exec next typegen && pnpm tsc --noEmit` (this type-checks every caller).
- `pnpm vitest run tests/permissions tests/comments` against the real test database.
- `pnpm build` once: it proves Next accepts `export const x = defineAction(...)` in a `"use server"` file (it requires an exported function, and the helper returns an async one).

**Commits**

- `refactor(actions): add defineAction and log action, user and workspace on unexpected failures`
- `refactor(comments): declare comment actions with defineAction`

Also add one line to `project-conventions` under "Server actions vs route handlers": prefer `defineAction` for new actions.

**Report this too (do not fix here):** how many `runAction(` calls exist versus `assertCan(` calls in `app/actions/` (at creation: 214 versus 41). Where the rest authorize inside `lib/`, that is fine only if every one does; list the actions you could not confirm.

### U4. Biome hook for Claude Code

**Precheck:** `.claude/hooks/biome-fix.mjs` exists, so skip.

**Steps**

1. Copy `references/biome-fix-hook.mjs` to `.claude/hooks/biome-fix.mjs`.
2. If `.claude/settings.json` does not exist, copy `references/claude-settings.json` there. If it does, merge the `hooks.PostToolUse` entry and keep everything else.
3. `pnpm biome check --write .claude` (CI lints this folder).

**Verify** by piping payloads to the script from the repo root:

```bash
printf 'export const a   =  {x:1}\n' > lib/zz-hook.ts
echo '{"tool_input":{"file_path":"lib/zz-hook.ts"}}' | CLAUDE_PROJECT_DIR=$PWD node .claude/hooks/biome-fix.mjs; echo "exit=$?"   # 0, file reformatted
echo '{"tool_input":{"file_path":"db/migrations/x.ts"}}' | CLAUDE_PROJECT_DIR=$PWD node .claude/hooks/biome-fix.mjs; echo "exit=$?"  # 0, ignored
echo 'not json' | CLAUDE_PROJECT_DIR=$PWD node .claude/hooks/biome-fix.mjs; echo "exit=$?"                                              # 0, never blocks
rm lib/zz-hook.ts
```
The payload shape (`tool_input.file_path`) and the rule that exit code 2 sends stderr back to Claude come from the Claude Code hooks documentation. Re-check them there if a Claude Code update changes hooks.

**Tell the user** this file is shared: everyone who uses Claude Code in the repository gets the hook.

**Commit:** `chore(claude): format and lint edited files with Biome after each edit`

### U5. Log failed background jobs

**Precheck:** `worker.js` already defines `traced(`, so skip.

`worker.js` already sends each job id to `/api/jobs/*` as `x-request-id`, so a job's route logs can be joined to the worker's. What is missing is a log line when a handler throws before or outside a route call.

**Steps**

1. Add this after the `logger` definition in `worker.js`:

   ```js
   /** Logs a job failure with the queue name and job ids, then rethrows so pg-boss still retries. */
   function traced(name, handler) {
     return async (jobs) => {
       try {
         return await handler(jobs);
       } catch (error) {
         const list = Array.isArray(jobs) ? jobs : [jobs];
         logger.error({ err: error, job: name, jobIds: list.map((job) => job?.id) }, "job failed");
         throw error;
       }
     };
   }
   ```
2. Wrap each registration: `await boss.work("email.send", traced("email.send", handleEmail));`. Do this for every `boss.work(` call in `main` and `startVideoWorkers`, keeping the options argument where there is one.

**Verify:** `node --check worker.js`, `pnpm biome ci worker.js`, and `pnpm vitest run tests/worker`. `tests/worker/handlers.test.ts` needs RustFS on port 9000 (`bash scripts/stack.sh dev up`); if it fails with `ECONNREFUSED 127.0.0.1:9000`, run it once with your change stashed. If it fails the same way, it is the environment, not this upgrade, and the report says so.

**Commit:** `chore(worker): log failed jobs with queue name and job ids`

### U6. Pull request template

**Precheck:** `.github/pull_request_template.md` exists, so skip.

Copy `references/pull-request-template.md` to `.github/pull_request_template.md`. If you did not apply U1, delete the health-check line. **Commit:** `docs: add a pull request checklist`

### U7. Debugging section in the runbook

**Precheck:** `docs/runbook.md` already has a "Debugging" heading, so skip.

`CONTRIBUTING.md` says never to document behaviour you have not verified. Add a `## Debugging` section after `## Operations` containing only what you can confirm in this checkout. Facts checked when this skill was written:

- **Logs** are JSON to stdout (pino). Level is `debug` in development and `info` in production (`lib/logger.ts`). Secrets and tokens are redacted there. Take the exact `docker compose` invocation (file and `--env-file` flags) from the runbook's own commands, for the `app` and `worker` services.
- **After U3,** an unexpected action failure logs `Unexpected server action failure` with `action`, `userId` and `workspaceId`.
- **Tracing a job:** the worker sends the job id as `x-request-id` to `/api/jobs/*`; those routes log it as `requestId` and echo it in the response header. Search the app and worker logs for the same id.
- **Failed jobs:** pg-boss 10 keeps them in Postgres:

  ```sql
  select name, state, retry_count, created_on, completed_on, output
  from pgboss.job where state in ('failed', 'retry') order by created_on desc limit 20;
  ```

  Confirm the schema name is still `pgboss` (`new PgBoss(databaseUrl)` in `worker.js` sets none).
- **Slow queries, development or a scratch copy only:** `ALTER DATABASE app SET log_min_duration_statement = '200ms';` applies to new connections and Postgres then logs `duration: ... statement:`. Statements are logged with bound values unless you also set `log_parameter_max_length = 0`, so never enable it on production data. Undo with `ALTER DATABASE app RESET log_min_duration_statement;`.
- **Reproducing:** `bash scripts/stack.sh dev up`, `pnpm migrate`, `pnpm seed`, and the read-only mock API in `README.md`; one test file with `pnpm vitest run tests/<path>`.

Write for an operator, lead with the most common task, and link instead of copying. **Commit:** `docs(runbook): add a debugging section`

### U8. Dependabot

**Precheck:** `.github/dependabot.yml` exists, so skip. **Ask first.**

Copy `references/dependabot.yml` to `.github/dependabot.yml`. Minor and patch updates are grouped into one weekly pull request; majors arrive one by one. It deliberately leaves out `github-actions`, because `ci.yml` pins third-party actions to commit SHAs and bumps them by hand. **Commit:** `chore(deps): add weekly grouped Dependabot updates`

## Propose only (describe in the report, do not implement)

- **Branded id types** (`WorkspaceId`, `TicketId`) so ids cannot be swapped. Touches most of `lib/`; needs a design decision.
- **Admin view of failed jobs** over `pgboss.job`. This is a feature, so it follows the normal plan-and-approve loop.
- **Error tracking** (Sentry or OpenTelemetry). New dependency and a privacy decision.
- **Showing a short error reference to users** when an action fails unexpectedly. Needs a new field on `ActionError` and strings in both `messages/en.json` and `messages/ja.json`.
- **Converting `worker.js`, `cli.js`, `migrate.js` to TypeScript.** About 1,000 lines outside `tsc`; the esbuild bundles and Docker image must keep working.
- **Dead-code scan:** `pnpm dlx knip` as a one-off (it adds nothing to `package.json`). Report findings; deleting code goes through `code-health`.
- **Converting the remaining actions files to `defineAction`,** one file per commit, after the user agrees.

Already in place, so not upgrades: Vitest coverage thresholds in `vitest.config.mts`, `pnpm audit` in CI, request-id passing from worker to job routes.

## Finish

1. Re-run the full baseline: `pnpm biome ci .`, `pnpm exec next typegen && pnpm tsc --noEmit`, `pnpm vitest run`, `node scripts/check-health.mjs` (if U1 was applied).
2. Leave the branch ready for review: clean working tree, one commit per upgrade, nothing generated or committed outside the upgrades. Do not produce patch files.
3. Push the branch only when the user asks (`git push -u origin <branch>`), then report it.

## Report format

```
Branch: chore/code-health-fix-2026-12-18 (base abc1234)
Baseline: biome ok, tsc ok, 289 test files ok   (or: tests not run, no database)
Applied:   U1 ratchet, U2 import rules, U3 defineAction + comments.ts, U4 hook, U5 job logging, U6 PR template, U7 runbook
Fixed:     U1 findings - 3 console.log, 2 raw hex, 1 any, 1 file split; left for code-health: <files>
Skipped:   U8 (user declined); U5 (already done)
Verified:  per upgrade, what you ran and what it showed
Needs a human: actions whose authorization could not be confirmed (list), hook is shared config, baseline numbers
Propose only: items from the list above that are worth doing next
Branch ready: chore/code-health-fix-2026-12-18 (one commit per upgrade, not pushed)
```

## Keeping this skill current

Templates are snapshots of this repository's state. When `biome.json`, `_result.ts`, `worker.js` or the CI workflow change shape, re-test the matching template (the verify steps are the test) and update it. If an upgrade is skipped twice for the same reason, change the upgrade rather than skipping it again.
