# Mock fixture API

The read-only fixture API at `/api/mock/[...path]` serves stable shapes for demos, the screenshot job and tests without Postgres. There is no separate mock-server process: product screens use Postgres, while this endpoint is backed by `lib/mock/api.ts`, `lib/mock/data/*` and `lib/mock/types.ts`. The mock AI provider lives at `/api/mock/ai/v1/chat/completions`.

In production the endpoint returns 404 unless `ALLOW_MOCK_API=1` is set, since it is intended for demos and test builds only. Responses are wrapped as `{ ok: true, data }`; unknown endpoints and unknown keys return 404 with `{ ok: false, error: { code: "not_found" } }`.

Workspace and project keys follow the same rules as the real API: `demo` resolves to `acme`, `DEMO` to `ENG`, and `DOCS` to `AUTH`. Searches are substring-only (JQL is not parsed).

The `tickets` list also carries `gitStatus`, the PR/MR icon shown on board cards.

## Endpoint examples

```text
/api/mock/workspaces
/api/mock/workspaces/demo
/api/mock/me
/api/mock/workspaces/demo/projects
/api/mock/workspaces/demo/projects/ENG
/api/mock/workspaces/demo/tickets?project=DEMO
/api/mock/workspaces/demo/meetings
/api/mock/workspaces/demo/meetings?project=ENG
/api/mock/workspaces/demo/ticket/ENG-42
/api/mock/workspaces/demo/spaces
/api/mock/workspaces/demo/spaces/AUTH
/api/mock/workspaces/demo/pages/DOCS
/api/mock/workspaces/demo/pages/AUTH/pg-1
/api/mock/workspaces/demo/pages/AUTH/pg-1/versions
/api/mock/workspaces/demo/notifications
/api/mock/workspaces/demo/members
/api/mock/workspaces/demo/invites
/api/mock/workspaces/demo/sessions
/api/mock/workspaces/demo/storage
/api/mock/workspaces/demo/people
/api/mock/workspaces/demo/statuses
/api/mock/workspaces/demo/types
/api/mock/workspaces/demo/projects/ENG/fields
/api/mock/workspaces/demo/projects/ENG/releases
/api/mock/workspaces/demo/projects/ENG/components
/api/mock/workspaces/demo/projects/ENG/labels
/api/mock/workspaces/demo/projects/ENG/sprints
/api/mock/workspaces/demo/projects/ENG/members
/api/mock/workspaces/demo/projects/ENG/roadmap
/api/mock/workspaces/demo/projects/ENG/ticket-templates
/api/mock/workspaces/demo/projects/ENG/baselines
/api/mock/workspaces/demo/projects/ENG/meetings
/api/mock/workspaces/demo/projects/ENG/access-requests
/api/mock/workspaces/demo/ticket/ENG-42/worklogs
/api/mock/workspaces/demo/ticket/ENG-42/attachments
/api/mock/workspaces/demo/ticket/ENG-42/watchers
/api/mock/workspaces/demo/ticket/ENG-42/checklists
/api/mock/workspaces/demo/ticket/ENG-42/devlinks
/api/mock/workspaces/demo/ticket/ENG-42/comments
/api/mock/workspaces/demo/ticket/ENG-42/comments/closed
/api/mock/workspaces/demo/ticket/ENG-42/comments/c-eng42-23/replies
/api/mock/workspaces/demo/templates
/api/mock/workspaces/demo/automation-runs
/api/mock/workspaces/demo/project-templates
/api/mock/workspaces/demo/integrations
/api/mock/workspaces/demo/saved-filters
/api/mock/workspaces/demo/dashboard
/api/mock/workspaces/demo/search?q=login
/api/mock/workspaces/demo/tokens
/api/mock/workspaces/demo/webhooks
/api/mock/workspaces/demo/deliveries
/api/mock/workspaces/demo/automations
/api/mock/invites/invite-demo-token
/api/mock/admin
/api/mock/admin/users
/api/mock/admin/workspaces
/api/mock/admin/audit
/api/mock/admin/health
/api/mock/admin/activity
/api/mock/announcements
```

## Intentionally not covered

- **Mutations.** The API is read-only; `/api/v1` writes (ticket status changes, sprint start/complete, token revoke, wiki page creation) have no mock equivalent.
- **Meeting action items.** `Meeting` mirrors `MeetingListItemView` (counts only); action items live on `MeetingDetailView`, which has no mock endpoint.
- **Personal iCalendar feed** (`/api/feed/<token>.ics`), whose token is a per-user credential rather than fixture data.
- **Feedback board** (`/feedback`), which belongs to no workspace and is mostly mutations.
- **Saved AI chats**, which are private per-user data.
- **Day plan** (`/w/[ws]/day-plan`, including its Team tab), for the same reason.

Known fixture gaps to fill when next touching those areas: ticket relations/links and activity feed, per-sprint burndown series and scope changes, wiki page comments/reactions/backlinks, notification preferences, workspace AI settings, and account 2FA/preference fields on `Person`.
