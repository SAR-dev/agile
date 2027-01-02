# 07 — Wiki and the shared editor

Wiki content lives in **spaces** holding nested pages with ACLs, drafts, immutable version history, restore, templates, labels, backlinks, reactions and anchored comments. Every rich-text surface in the app — ticket descriptions, wiki pages, comments and private notes — shares one TipTap extension list and `.wiki-prose` style, different only by **capability preset**.

![Wiki page with title, formatted content and page actions](../screenshots/10-wiki-page.png)

## Spaces, ACL and the page tree

```mermaid
flowchart LR
    Owner["Workspace owner"] --> Admin["effectiveSpaceAccess = admin<br/>all pages"]
    Member["Workspace member"] --> PageGrant{"Page has inherit_space_access = false<br/>and a page_permissions grant?"}
    PageGrant -- Yes --> Exact["exact grant<br/>none | view | edit | admin"]
    PageGrant -- No --> SpaceGrant["space_members.memberAccess<br/>?? spaces.defaultAccess"]
    Exact --> Check{"can() checks:<br/>page:view / page:edit / space:access"}
    SpaceGrant --> Check
    Check --> Tree["One batched workspace-scoped ACL query<br/>(lib/wiki/page-visibility.ts canRead)<br/>for tree, links, macros, labels, stars"]
```

| Effective access | `page:view` | `page:edit` | `space:access` |
| --- | --- | --- | --- |
| `none` | no | no | no |
| `view` | yes | no | no |
| `edit` | yes | yes | no |
| `admin` | yes | yes | yes |

`setPagePermissions()` takes `pg_advisory_xact_lock(hashtext('page-acl:' || pageId))` and replaces grants with workspace members only. Removing a grant also removes watches via `page_permissions_revoke_watch`.

Pages form a nested tree with fractional `rank`; `pages_validate_parent` keeps a page inside its space. Moving a page takes an advisory lock on the space and uses `isAncestorOf()` to reject cycles. **Above 300 pages** (`TREE_NAV_LAZY_THRESHOLD`), the sidebar ships a slim two-level tree and fetches children on expand (250-byte-per-node budget). `getPage()` records a daily view, resolves ancestor breadcrumbs with per-ancestor ACL checks, related tickets (filtered by project visibility), draft status and verification state.

**Templates** (`lib/wiki/templates.ts`): six immutable global built-ins (`workspace_id = NULL`, `is_builtin = true`: Meeting notes, Sprint retro, Spec, Decision record, How-to guide, Release notes) plus custom templates shared across a **workspace**, not scoped per space. Creating, editing, deleting or saving a page as a template requires `workspace:manage`; space settings simply display the workspace's template list.

## One editor, three capability presets

`components/wiki/editor/capabilities.ts` defines presets and host capabilities:

```mermaid
flowchart TB
    subgraph Presets["Preset (what the surface allows)"]
        Full["full<br/>wiki pages & ticket descriptions<br/>headings, lists, mentions, #KEY chips,<br/>page links, media, diagrams, macros"]
        Notes["notes<br/>formatting only<br/>no uploads or embeds"]
        Comment["comment<br/>light formatting + mentions"]
    end
    subgraph Host["Host capabilities (what the deployment/context enables)"]
        H1["upload"]
        H2["searchTickets · searchMembers · searchPages"]
        H3["fetchLinkEmbed"]
        H4["ai"]
    end
    Full --> FE["featureEnabled(feature)<br/>= preset includes feature<br/>AND required host capability enabled"]
    Notes --> FE
    Comment --> FE
    H1 --> FE
    H2 --> FE
    H3 --> FE
    H4 --> FE
    FE --> UI["Toolbar & menus hide controls<br/>instead of rendering dead buttons"]
```

All content is validated server-side by `lib/editor/validate-content.ts` (`checkContentJson`: depth ≤ 20, ≤ 4000 nodes, ≤ 20000 text chars, ≤ 400K JSON chars, safe hrefs, attachment-only images); wiki schemas additionally allow `pageLink`, `tocMacro` and `childPagesMacro`. Macros store **no data** — table-of-contents and child-pages macros are attribute-free atoms derived at render time.

## Drafts and conflict-aware publishing

Editing auto-saves a draft (1,500 ms debounce, sequenced saves) with `baseVersionId` and `premergeContentJson`. Publishing is a **Git-style three-way merge** (`lib/wiki/merge.ts`) of `base`, `current` and `yours`, serialized per page by `pg_advisory_xact_lock(hashtext(page.id))`.

```mermaid
flowchart TD
    Pub["publishAction(title, contentJson, baseVersionId, force?)"] --> Lock["SELECT pg_advisory_xact_lock(hashtext(page.id))"]
    Lock --> Fresh["Re-read currentVersionId, current title & content"]
    Fresh --> Force{"force = true?"}
    Force -- Yes --> Commit["commitVersion(max+1)"]
    Force -- No --> Base{"base == current?"}
    Base -- Yes --> Commit
    Base -- No --> LCS["mergeWikiDocs(base, current, yours)<br/>LCS align blocks on both sides<br/>stableStringify structural equality<br/>(MAX_LCS_CELLS = 4,000,000)"]
    LCS --> Seg["mergeSegment per aligned segment:<br/>one-sided change → take it<br/>identical change → collapse<br/>both-only additions → concatenate<br/>different in-place edits → conflict panel"]
    Seg --> Conflict{"conflictBlocks?"}
    Conflict -- Yes --> KeepDraft["Keep publisher's draft with<br/>merged content, new baseVersionId<br/>+ premergeContentJson<br/>→ UI shows ConflictBanner"]
    Conflict -- No --> Commit
    Commit --> Version["INSERT page_versions (immutable)<br/>UPDATE pages: title, current_version_id,<br/>content_text, updated_at"]
    Version --> Derive["Same transaction:<br/>syncTicketRefs · syncPageBacklinks"]
    Derive --> Post["Post-commit:<br/>firePagePublished · notifyPageMentions<br/>notifyPageWatchers (v1 = published, else updated)"]
```

### Example: two editors, one base

```text
base    [ Intro, "A: Old release notes",   "B: Roadmap", Footer ]
current [ Intro, "A: Spring release notes","B: Roadmap", Footer ]   (Editor 1)
yours   [ Intro, "A: Old release notes",   "B: Roadmap", "C: FAQ" ] (Editor 2)

mergeWikiDocs output:
  [ Intro, "A: Spring release notes", "B: Roadmap", "C: FAQ", Footer ]
  conflictBlocks = 0  →  both edits combine, one new version is committed.

If both editors changed block A differently:
  [ Intro, panel{ "Current version": ..., "Your version": ... },
    "B: Roadmap", "C: FAQ", Footer ]
  conflictBlocks = 1  →  the editor shows a conflict panel for manual resolution;
  "Overwrite" restores premergeContentJson and republishes with force: true.
```

Title conflicts follow a simple rule: if the incoming title equals `base.title`, keep `fresh.title`; if both changed differently, keep `fresh.title` and set `titleConflict`. **Restore** (`restoreVersion`) copies an older title/content into `max(version_number) + 1`, so history is append-only and backlinks are re-synced in the same transaction.

## Page links store only a target id

```mermaid
sequenceDiagram
    autonumber
    participant Node as "pageLink node in content JSON"
    participant Resolve as lib/wiki/page-links.ts resolvePageLinks()
    participant DB as PostgreSQL
    participant Reader as Reader

    Node->>Resolve: target page UUID only<br/>(no title, href or access state stored)
    Resolve->>DB: one batched workspace-scoped query (≤ 1000 ids)
    DB-->>Resolve: {ok: title only when readable,<br/>restricted, deleted, missing}
    Resolve-->>Reader: render title or safe placeholder
    Note over DB: syncPageBacklinks() rewrites page_backlinks<br/>inside the version commit transaction
```

Because stored content carries only the target id, **renames and moves never break links** and saved documents never leak an unauthorized page title. `listPageBacklinks` checks both target and source ACLs. `syncTicketRefs` resolves `KEY-N` references inside the workspace so wiki ↔ ticket links stay valid.

## Comments, reactions, labels and review

Page comments (`page_comments`, `page_comment_reactions`) mirror ticket threads — open/closed, one pinned summary, one-level replies, keyset paging — and additionally support `anchor_json` / `anchor_version_id` for inline anchored comments. Page labels, stars, watchers, reactions, verification state and stale-page review (`lib/wiki/stale.ts`, 7-day dedupe) round out the space tools.

## Next

[08 — Attachments and media](08-attachments-and-media.md) shows how files, images and video are handled.
