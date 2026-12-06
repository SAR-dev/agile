# Current phase

**Phase 0: Foundation and Infrastructure** (see project-plan.md, section 6)
Branch: `phase-0-foundation`
Skills to use: `project-conventions`, `testing`, `deploy-selfhost`

## Goal

A running skeleton that deploys from day one.

## Tasks

- [ ] Init Next.js + TypeScript, Biome (`next` and `react` domains), Tailwind, path aliases
- [ ] Optional pre-commit hook (lefthook) running `biome check --staged`
- [ ] Docker Compose: Postgres (pgvector image), MinIO, Mailpit, app, worker, Caddy; `.env` handling
- [ ] Drizzle setup, first migration, seed script
- [ ] pg-boss worker process and a test job
- [ ] SMTP email sending with a template system; Mailpit for development
- [ ] CI: `biome ci`, `tsc --noEmit`, unit tests, Docker build
- [ ] Deploy the empty app to the server over HTTPS
- [ ] `CLAUDE.md` and first skills committed

## Done when

Pushing to main builds an image and a "hello" page is live over TLS; a test email arrives in Mailpit;
a fresh AI session can run lint, typecheck and tests using only `CLAUDE.md` and the skills.

## Notes / decisions made during this phase

(none yet)

---

How to use this file: when a phase starts, copy its tasks and "done when" from project-plan.md section 6.
Tick tasks as they are finished. When the phase ends, reset the file for the next phase.
