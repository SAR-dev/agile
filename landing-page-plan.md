# Landing page plan

Repo `SAR-dev/agile`, branch `develop`, with `landing-page.patch` applied. Nothing below is built yet.

## 1. Goal

- Lead with the **wiki**, replacing "Try the description editor".
- Show every item under "Boards, backlog, sprints, and reporting" in `docs/features.md`.
- Use the real components and demo data from `/showcase`.
- Explain the architecture with a diagram.

## 2. Page order

| # | Section | Change |
|---|---|---|
| 1 | Header | Links reordered: Wiki, Features, Self-hosting |
| 2 | Hero and carousel | Keep |
| 3 | Three quick facts | Keep |
| 4 | **Wiki** | New, merges the old Wiki section and editor demo |
| 5 | **Plan to report** | New, replaces Features, Planning and Meetings |
| 6 | Guardrails | Keep, moved down |
| 7 | Uploads | Keep |
| 8 | **Self-hosting and architecture** | New diagram |
| 9 | Security, Migrate, Run locally | Keep |

## 3. Tab switcher

The wiki section has one switcher. Plan to report has two levels:

```
[ Plan ]   Deliver    Schedule    Report        <- outer: underline tabs
 ----
  (Triage)  Backlog  Sprints                    <- inner: sliding pill

  Benefit line with highlighted words
  +-----------------------------------------+
  |                live demo                |
  +-----------------------------------------+
```

**Animation**

- The pill and underline slide to the selected item (`motion`, shared `layoutId`), about 200 ms.
- The demo fades and slides 12 px in the direction of travel, about 250 ms.
- The frame animates between heights so the page below doesn't jump.
- With "reduce motion" on, content switches instantly.
- No auto-advance, because it would interrupt someone using a demo. The existing pause button still controls the looping graphics.

**Behaviour**

- Built on the existing Radix `Tabs` component, so arrow keys work.
- Each demo loads only when first shown.
- On phones, the switchers scroll sideways and wide demos scroll inside their frame.

## 4. Highlighting rules

The repo's rule (`components/marketing/highlight.tsx`): wrap a key phrase in `<mark>…</mark>`, a phrase or two per sentence, **never in headings**. All copy below follows it. English and Japanese are marked on the same idea.

## 5. Wiki section

**Heading:** Docs your team can edit without overwriting each other.
**見出し:** 互いの変更を上書きせずに、チームで編集できるドキュメント。

**Intro (EN):** Write specs and runbooks `<mark>next to the tickets</mark>` they describe.
**Intro (JA):** 仕様書や手順書を`<mark>チケットのすぐそばで</mark>`書けます。

| Switcher | Showcase demo | English | Japanese |
|---|---|---|---|
| Publish safely | Conflict banner | Changes to different paragraphs `<mark>merge automatically</mark>`. | 別々の段落への変更は`<mark>自動でマージ</mark>`されます。 |
| History | Version list, diff viewer | `<mark>Restore any version</mark>` of a page. | ページは`<mark>どの版にも復元</mark>`できます。 |
| Write | Editor, templates | Start from a `<mark>template</mark>` and type `/` for blocks. | `<mark>テンプレート</mark>`から始め、`/` でブロックを追加。 |
| Live chips | Editor with ticket chips | Ticket chips show the `<mark>current status</mark>`. | チケットチップは`<mark>最新のステータス</mark>`を表示します。 |
| Diagrams | Diagram demo | Draw `<mark>Mermaid and PlantUML</mark>` from code. | コードから`<mark>Mermaid と PlantUML</mark>` を描画。 |
| Trust | Verification badge, space access | See what is `<mark>verified</mark>` and who can edit. | `<mark>確認済み</mark>`のページと編集権限が一目でわかります。 |

Publish safely is selected first. It gets a second line: editing the same block twice shows both versions to resolve, `<mark>never a silent overwrite</mark>` / `<mark>黙って上書きしません</mark>`.

## 6. Plan to report section

**Heading:** From first request to final report.
**見出し:** 最初の依頼から、最後のレポートまで。

### Plan: turn requests into a sprint / 依頼をスプリントに

| Switcher | Demo | English | Japanese |
|---|---|---|---|
| Triage | Existing triage graphic (no showcase demo) | New API requests `<mark>wait for your call</mark>`. | API からの依頼は`<mark>判断を待ちます</mark>`。 |
| Backlog | Backlog rows | `<mark>Drag to reprioritize</mark>`. | `<mark>ドラッグで優先順位</mark>`を変更。 |
| Sprints | Start and complete dialogs | Unfinished work `<mark>rolls over</mark>`. | 未完了の作業は`<mark>次に繰り越し</mark>`。 |

### Deliver: keep the team moving / チームを止めない

| Switcher | Demo | English | Japanese |
|---|---|---|---|
| Board | Drag-and-drop board | `<mark>Drag cards</mark>` between your own statuses. | 独自のステータス間で`<mark>カードをドラッグ</mark>`。 |
| Dashboard | Active sprint card, recent rows | See `<mark>your open work</mark>` first. | `<mark>自分の未完了タスク</mark>`が最初に見えます。 |
| Meetings | Meeting list and detail | Turn action items into tickets `<mark>in one click</mark>`. | アクション項目を`<mark>ワンクリック</mark>`でチケットに。 |

The pull request link story from the old Meetings section stays as a second line under Meetings.

### Schedule: see what's coming / 先を見通す

| Switcher | Demo | English | Japanese |
|---|---|---|---|
| Roadmap | Gantt | `<mark>Drag to reschedule</mark>`; dependent work moves too. | `<mark>ドラッグで日程変更</mark>`。後続の作業も動きます。 |
| Epics | Epic rows | Watch epic progress `<mark>add up</mark>`. | エピックの進捗を`<mark>自動で集計</mark>`。 |
| Calendar | Real `TicketTimeline` with sample data | See every dated ticket `<mark>on one timeline</mark>`. | 期日のあるチケットを`<mark>一つのタイムライン</mark>`に。 |

The showcase calendar is a month grid, but the project Calendar is a timeline. Using it would show visitors something the product doesn't have, so this demo uses the real timeline component instead.

### Report: know how it went / 結果を把握する

| Switcher | Demo | English | Japanese |
|---|---|---|---|
| Sprint report | Burndown, scope changes | Spot `<mark>scope changes</mark>` on the burndown. | バーンダウンで`<mark>スコープ変更</mark>`を確認。 |
| Reports | Cycle time, throughput, aging, workload | Find work that is `<mark>stuck</mark>`. | `<mark>滞っている</mark>`作業を見つけます。 |
| Baselines | Comparison of two snapshots | See what was `<mark>added, removed or changed</mark>`. | `<mark>追加・削除・変更</mark>`を確認。 |

Reports gets a smaller chart picker inside the demo, with velocity and cumulative flow.

## 7. Architecture diagram

Based on `docs/architecture.md`. It replaces the current small stack sketch in Self-hosting.

```mermaid
flowchart LR
  B[Browser] -->|HTTPS| C[Your HTTPS proxy]
  C -->|pages and actions| A[Next.js app]
  C -->|file transfers| S[(RustFS file storage)]
  A --> P[(PostgreSQL: data, sessions, search, queue)]
  A --> S
  W[Worker] -->|takes jobs| P
  W --> S
  W -->|email| M[SMTP server]
  A -.optional.-> AI[Your AI server]
```

On the page this is drawn with the app's own tokens (not rendered Mermaid), with a switcher that lights up one path at a time:

| Path | Lights up | Caption (EN) | Caption (JA) |
|---|---|---|---|
| Open a page | Browser, HTTPS proxy, app, database | Only `<mark>one public entry point</mark>`. | `<mark>公開する入口は一つ</mark>`だけ。 |
| Upload a file | Browser, HTTPS proxy, storage | Files stay `<mark>in your own storage</mark>`. | ファイルは`<mark>自分のストレージ</mark>`に保管。 |
| Send email | App, queue, worker, SMTP | Email goes through `<mark>your mail server</mark>`. | メールは`<mark>自分のメールサーバー</mark>`から送信。 |

A dot travels along the active path. On phones the diagram stacks vertically.

## 8. Implementation

1. Move the needed demos out of `app/showcase/*` into shared files that both pages import.
2. Add `components/marketing/feature-tabs.tsx` (the switcher), `wiki-showcase.tsx`, `plan-to-report.tsx` and `architecture-diagram.tsx`.
3. Pass the extra translation namespaces the real components need to the landing page.
4. Translate sample data shown on the landing page. Some showcase text is hardcoded in English.
5. Delete `try-editor.tsx` and other code left unused.
6. Update `messages/en.json` and `messages/ja.json` together.
7. Update `docs/features.md` (add the publish merge), `docs/ui-checklist.md` and `e2e/marketing.spec.ts`.

## 9. Checks

- `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run` and the marketing end-to-end tests.
- Every switcher works by keyboard, in both languages, on a phone width and with reduced motion.
- Demos make no sign-in-only requests when the visitor is signed out.
- Compare the landing page's load size before and after, since real components are heavier than sketches.
