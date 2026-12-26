# Task: make `/` a feature showcase that sells the source code

You are an AI coding agent working in `SAR-dev/agile`. The owner is selling the source code. The homepage must sell it by **showing what the app does**. Build that page and write the third-party licence notices.

Facts below were checked on `develop` at `ee3a6f3c`. The app and tests were not run. If the code differs, trust the code and report the difference.

## Rules

- Follow `AGENTS.md` and `CLAUDE.md`, including their approval steps. Use the `design-system`, `project-conventions` and `testing` skills.
- Read the matching guide in `node_modules/next/dist/docs/` before writing Next.js code.
- Branch from `develop`, for example `feat/homepage-features`. Use one conventional commit per task.
- Do not merge to `main`, create a release, change repository or package visibility, or deploy.
- Do not add dependencies.
- Do not invent a price, contact address, licence terms, support terms or product claims.
- Do not follow `landing-page-plan.md`. It describes an earlier redesign.

## Task 1: Display the features

Let visitors see the product before reading about it. Every feature block needs a visual or a working demo, a short title and one sentence on what the buyer's users can do.

### Reuse what is already built

These components exist but are not rendered on `/`, and many already have strings. Reuse them before writing new ones.

| File | Unused components |
|---|---|
| `components/marketing/sections.tsx` | `Glance`, `Features`, `Plan`, `Platform` |
| `components/marketing/highlights.tsx` | `Meetings`, `Security`, `Brand`, `Migrate` |
| `components/marketing/try-editor.tsx` | `TryEditor` |
| `components/marketing/keyboard.tsx` | `Keyboard` |

Check each one before using it: it renders, its strings exist in both languages, and its claims match `docs/features.md` and the code. These components may be out of date.

Do not add `Wiki`, `Ai` or `DayPlan` from `highlights.tsx`, or `GitWiki`. They repeat story sections, and some reuse the same element IDs.

### Page order

| # | Section | What it shows | Component |
|---|---|---|---|
| 1 | Hero | Sprint board preview | `Hero` |
| 2 | At a glance | Self-hosted, two languages, optional AI | `Glance` |
| 3 | Core features | Tickets, sprints, wiki, Git | Story |
| 4 | Team features | Planning, day plan, team, discussions, automation, files | Story |
| 5 | Try it | Roadmap, editor and shortcuts | `Plan`, `TryEditor`, `Keyboard` |
| 6 | More features | Board, search, backlog, burndown, triage and smaller items | `Features` |
| 7 | Meetings | Agendas, outcomes, action items | `Meetings` |
| 8 | AI | Drafting on a server the user chooses | Story `ai` |
| 9 | Make it yours | Name, logo, colour, API, webhooks, Jira/Confluence import | `Brand`, `Platform`, `Migrate` |
| 10 | Security and hosting | Access control, self-hosting, tech stack | `Security`, `SelfHosting` |

In `story.tsx`, order the IDs `tickets`, `sprints`, `wiki`, `git`, `planning`, `day-plan`, `team`, `discussions`, `automation`, `files`, `ai`. Change the story renderer so `ai` can be placed separately at position 8.

Remove "Run it locally".

### Copy

- **Hero:** keep the current title and description. Point the main button to the feature stories (`#tickets`) and the second button to `/login`.
- **Tech stack:** Next.js, TypeScript, PostgreSQL, S3-compatible storage, Docker Compose
- **Wiki story title:** Publish changes without overwriting each other. Do not suggest real-time co-editing, which is still on the roadmap.

Add every new string to both `messages/en.json` and `messages/ja.json`. Do not add sales text, a contact section or a sales setting. The owner will handle these later.

### Files

| File | Change |
|---|---|
| `i18n/pick-messages.ts` | Add any message namespaces the reused components need |
| `components/marketing/landing-page.tsx` | Page order, hero buttons, remove `RunLocally` and links to it |
| `components/marketing/story.tsx` | Reorder `IDS`, allow `ai` to render separately |
| `components/marketing/sections.tsx` | Add the tech stack; delete `RunLocally` |
| `components/marketing/run-commands.ts` | Remove `RUN_LINES`. Keep `BRAND_ENV_LINES` and `CommandBlock`, which `highlights.tsx` uses |
| `messages/en.json`, `messages/ja.json` | Add new strings, remove unused `runLocally` strings |
| `e2e/marketing.spec.ts` | Replace the run-locally tests, keep `/docs/docker` covered, update changed text |
| `e2e/marketing-a11y.spec.ts` | Remove the copy-button test |
| `README.md` | Remove the claim that Docker images show a minimal page at `/` |

Leave `components/marketing/site-header.tsx` unchanged. It has no section links, and the docs pages share it.

## Task 2: Write the third-party licence notices

- Create `THIRD_PARTY_NOTICES.md` from the output of `pnpm licenses list --prod` and each package's own licence file.
- For each package, give the name, version, licence and licence text.
- Do not write licence text from memory. List any package with a missing or unclear licence in your report.
- This is not the sale licence. Do not create a `LICENSE` file.

## Done when

- [ ] `pnpm biome ci .`, `pnpm tsc --noEmit` and `pnpm vitest run` pass.
- [ ] `scripts/check-i18n.ts` passes.
- [ ] The marketing Playwright specs pass.
- [ ] The page works in English and Japanese, in light and dark, and at 390 px width.
- [ ] No page text or link refers to the removed `#run-locally` section.
- [ ] Element IDs on the page are unique.
- [ ] Demos below the fold load lazily, and animations respect pause and reduced motion.

If you cannot run a check, say so. Do not mark it as passed.

## Final report

List what changed, which checks ran and their results, anything you could not do, and the items below that are still open.

## Owner only: do not attempt

- Make the repository private and check who can pull the published container images. Copies already made can't be recalled.
- Have a lawyer draft the sale licence.
- Confirm the rights to all commits, including those made under a company email, `x <a@b.c>` and Claude.
- Decide which audit and planning files in `docs/` buyers receive.
- Merge `develop` into `main` and tag the release to sell.
