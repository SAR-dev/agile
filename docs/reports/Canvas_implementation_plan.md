# Canvas: implementation plan

For SAR-dev/agile, branch `develop` at `c9a23fad` · 27 December 2026 · Final

## Summary

Canvas is a personal writing area in each workspace. It uses the wiki’s editor components. A canvas is private to its creator until they share it with named workspace members, who can **read it but not edit it**.

The editor is mostly reusable. Most of the work is access control: uploaded files, notifications and content that carries titles from elsewhere.

## Scope

| In the first version | Left for later |
| --- | --- |
| Many canvases per person, in a flat list | Folders and nesting |
| “My canvases” and “Shared with me” | Public links, sharing outside the workspace |
| Share with members, view only | Editing by anyone but the owner |
| Images, video, audio, diagrams, sketches | Comments |
| Ticket chips, page links, link previews, mentions (no notice) | Table of contents and child-pages blocks |
| Explicit Save, local draft, conflict warning | Search, AI assist, export |
| In-app notice when something is shared with you | Email notice, mention notices |
| Permanent delete, with a confirmation | Trash and restore |

## Decisions

These are settled for this plan. Changing one before its phase starts is cheap.

| Topic | Decision | Phase |
| --- | --- | --- |
| Sharing targets | Named members only. No “whole workspace” option or public link | 1 |
| Workspace owners | Cannot read, edit or delete another person’s canvas or its files | 1 |
| Canvas owner leaves | Canvases are hidden and all shares on them are removed. An owner re-invited within 30 days gets them back as private | 1 |
| Cleanup after leaving | After 30 days, the canvases and their files are permanently deleted | 2 |
| Upload limits and optimization | Canvas has its own setting, managed by the system admin in `/admin` | 2 |
| Canvas owner is deactivated | People it was shared with can still read it | 1 |
| Files on delete | Permanently removed by the existing cleanup job, about a day later | 2 |
| Files from elsewhere | A canvas may only embed files uploaded to that canvas | 2 |
| Ticket chips | Allowed. A reader who cannot view the project sees the key only, without title or status | 4 |

Note on quota:

Canvas files count toward the workspace quota. Workspace owners see them in the total but not in the file list.

## Design

### Separate tables

A hidden “personal” wiki space would not be private, because `can()` makes a workspace owner admin of every space and page. Canvas gets its own tables and service, and shares only editor components and rendering.

### Data model

- `canvases`: `id`, `workspace_id`, `owner_id`, `title`, `content_json`, `content_text`, `version`, `owner_left_at`, `created_at`, `updated_at`, `deleted_at`.
  - `workspace_id` cascades. `owner_id` restricts, as other author references do.
  - `owner_left_at` is set when the owner is removed from the workspace and cleared when they rejoin.
  - `version` is an integer for conflict detection. `updated_at` is not used for this, because Postgres keeps microseconds and a JavaScript date keeps milliseconds.
- `canvas_shares`: `canvas_id`, `user_id`, `created_at`, with a composite primary key. A row means read access.
- `attachments`: add `canvas_id` and its index, and include it in `attachments_single_parent_check`. The check currently covers ticket, comment, page and meeting. Add `canvas` to `attachments_upload_context_valid`.
- `notification_type`: add `canvas_shared`, in Phase 5 only. Adding it earlier breaks `tsc` until every place that handles notification types is updated.

The next migration number is `0055`.

### Access rules

| Action | Canvas owner | Shared with | Other members, including workspace owner |
| --- | --- | --- | --- |
| Read and download files | Yes | Yes | Not found |
| Edit and upload | Yes | No (forbidden) | Not found |
| Share, unshare, delete | Yes | No (forbidden) | Not found |

- Any member can create a canvas (`canvas:create`).
- Add `canvas:view` (owner and shared members) and `canvas:manage` (owner only) to `lib/permissions/can.ts`. The workspace owner role grants nothing for either.
- Refuse all three actions when `ctx.apiTokenId` is set. Without an explicit refusal, a write-scoped token would pass the scope check.
- `assertCan` throws “forbidden” for a member without the right. The canvas service must turn a failed view check into “not found”.
- The reader and the canvas owner must both be workspace members. A deleted canvas is not found for everyone.
- Sharing checks the target’s membership inside the same transaction, locking that row, so a share cannot slip in while the person is being removed.

This is privacy inside the app. Whoever runs the server can still read the database and file storage.

## Phases

Each phase can be merged on its own and must pass Biome, `tsc` and `pnpm test`. Screens ship with their English and Japanese strings in the same phase. Use one commit or more per phase.

### Phase 1: data and access

No visible change.

- Schema and migration for `canvases`, `canvas_shares` and `attachments.canvas_id`.
- A new migration that redefines `revoke_workspace_access()`. Copy the full body from `0044` and add, within that workspace: delete shares held by the departing person and shares on canvases they own, and set `owner_left_at` on their canvases.
- A new trigger on `memberships` insert that clears `owner_left_at` when the owner rejoins.
- In `db/handwritten-migrations.json`, point the `revoke_workspace_access` entry at the new file and register the new trigger function.
- `can()` actions, `lib/canvas/` service and Zod schemas, `app/actions/canvas.ts`.
- Save takes `expectedVersion` and updates in one conditional statement. Sharing does not change the version.
- Validate content with `lib/editor/validate-content.ts`, allowing `pageLink` as an extra node type. It is not in the base set.
- Test factory for canvases.

**Done when** tests cover owner, shared member, unshared member, workspace owner, other workspace, signed out, API token and invalid input. Tests also cover member removal, owner removal and re-invite, and a raw SQL attempt to give a file two parents.

### Phase 2: files

This is the main risk. No canvas screen is built before it passes.

| Where | Problem today | Change |
| --- | --- | --- |
| `download.ts`, `downloadUrl` | A file with no page, meeting or ticket is downloadable by any member | Add a canvas branch. Check access before file status, and answer “not found” |
| `list.ts`, `listForWorkspace` | The same kind of row is listed on the storage screen | Show canvas files only to people who can view the canvas, labelled “Canvas” |
| `download.ts`, `remove` | Workspace owners can delete any file | Canvas branch first, requiring `canvas:manage`. Refuse to delete a file the saved canvas still embeds |
| `shared.ts`, `resolveUploadTarget`, `assertTargetFileCount` | No canvas target | Add it, checked with `canvas:manage` |
| `upload.ts`, `schemas.ts`, `upload-client.ts` | Same | Add `canvasId`, a `canvas` upload context and a `canvases/<id>` storage prefix |
| `upload.ts`, `confirmUpload` and `cancelUpload` | Only check who uploaded | For canvas files, also require `canvas:manage` |

All paths are under `lib/attachments/`.

Also in this phase:

- Save rejects any image, video, audio, diagram or sketch that points to a file outside this canvas. Otherwise shared readers would see broken blocks.
- Deleting a canvas sets `deleted_at` on the canvas and on its files. Never hard-delete the canvas row, because a cascade would drop the file rows and leave the stored objects behind.

The existing cleanup job (`lib/jobs/cleanup.ts` and `worker.js`) purges soft-deleted files after a day, so delete cannot be undone.

#### Admin upload and optimization settings

Add `canvas` as its own upload context, so the system admin can tune it without changing wiki uploads.

| Setting | Admin screen | Default |
| --- | --- | --- |
| Size limits for images, video, audio and other files | `/admin/settings/images` | 25 MB, as for wiki |
| Files per canvas | `/admin/settings/images` | 25, as for wiki |
| Image processing and thumbnails | `/admin/settings/images` | Processing off |
| Video compression | `/admin/settings/video` | Off |

- Add the context to `UPLOAD_CONTEXTS` and `UPLOAD_LIMIT_DEFAULTS` (`lib/images/context.ts`), the image policy schema (`lib/images/policy.ts`) and `VIDEO_CONTEXTS` with its settings (`lib/videos/context.ts`).
- Apply the file-count limit to canvas in `requestUpload`. Today it runs only for `ticket` and `wiki`.
- Where the context is missing on a row, fall back to `canvas` for canvas files, both in `confirmUpload` and in `lib/videos/job.ts`.
- Add the English and Japanese labels for both admin screens.

#### Cleanup after an owner leaves

Add one statement to `lib/jobs/cleanup-sql.mjs`, which both the cron cleanup and `worker.js` already run. It soft-deletes a canvas and its files when:

- `owner_left_at` is more than 30 days old, and
- the owner still has no membership in that workspace.

The existing file job then removes the stored objects about a day later, which frees the quota. Deactivating an account or archiving a workspace does not start the 30 days, because the membership remains.

**Done when** each leak in the table has a test, including a workspace owner who knows the file id. Tests also cover an admin limit applying to canvas only, and cleanup at 29 and 31 days, including an owner who rejoined.

### Phase 3: writing screens

Owners can use canvas. Sharing is not yet in the UI.

- Routes `/w/[ws]/canvas` and `/w/[ws]/canvas/[id]`, with loading states and a paginated list.
- Navigation entry, including the sidebar, mobile navigation and command palette.
- Reuse `components/wiki/editor/page-editor.tsx` with upload, ticket, member, page and link-preview capabilities. AI stays off.
- Add a way to turn off the wiki-only blocks. The `full` preset offers table of contents and child pages with no capability check.
- Write a small draft hook. The wiki’s is tied to spaces, pages and publishing. Keep the draft in `localStorage`, keyed by user and canvas.
- A stale save shows a conflict and keeps the local text.
- Delete originals after an image is blurred or cropped, as the wiki does.
- Delete with a confirmation that says it is permanent.

**Done when** a person can create, write, upload every media type, save, recover a draft, hit a conflict from a second tab and delete.

### Phase 4: sharing and reading

- Share dialog: search members (reuse `searchMembersAction`, leaving out yourself), add, list and remove.
- “Shared with me” list, showing the owner’s name.
- A **separate read view**, built like the wiki’s: server-rendered HTML with `renderWikiHtml`. Do not use `PageEditor` with `editable={false}`, which still draws the editing toolbar.
- Before rendering for a reader, remove the title and status from ticket chips whose project they cannot view. The chip stores both in the document, so hiding them in the browser is not enough.
- Resolve page links for the current reader, as the wiki does.

**Done when** a shared member can read text and every media type, loses access on unshare, and never receives a restricted ticket or page title in the response. A file link already issued stays valid for up to 5 minutes.

### Phase 5: notification

- Migration adding `canvas_shared`.
- Add it to `IN_APP_ONLY_TYPES`, so it is never emailed.
- Store only `canvasId` in the payload and join the title when reading.
- Filter these rows by current access in the inbox, unread count and filter counts. Do this for workspace owners too: the current `visibility()` function returns early for them.
- Coalesce on `canvasId`, so repeated share and unshare does not fill the inbox.
- Update the notification types, link builder, verb and icon maps, preferences page and messages.

**Done when** an unshared or deleted canvas leaves no visible notification or title, and no email is queued.

### Phase 6: finish

- End-to-end test: create, upload, share, read as a second user, unshare.
- Run the full Playwright suite against a production build. It is not part of CI.
- Update `docs/architecture.md`, `decisions.md`, `user-guide.md` and `permission-tree.md`, the permissions skill and `AGENTS.md`.
- Document the 30-day rule in the user guide, and tell people in the delete and leave wording that it is permanent.
- Update the matching files in `docs/ja/` and run `pnpm docs:stamp`.
- Record in `AGENTS.md` that canvas is left out of the mock API because it is private data.

## Basis

This plan comes from reading the code at `c9a23fad`. The app and its tests were not run, so run `pnpm test` once before Phase 1 to get a baseline.
