#!/usr/bin/env node
/**
 * Rebuilds the illustrated, role-aware tutorial in docs/user-guide.md and
 * docs/ja/user-guide.md from one chapter manifest. Every app page is listed in
 * the generated page map with the user role that can open it.
 *
 * Usage (from the repo root):
 *   pnpm screenshots                                  # capture fresh UI screenshots
 *   node scripts/update-user-guide-tutorial.mjs --from-screenshots
 *   node scripts/update-user-guide-tutorial.mjs --check   # CI: no writes
 *
 * `route` values must match scripts/screenshots.ts ROUTES; `--from-screenshots`
 * copies the matching files from screenshots/desktop/ using its report.json into
 * docs/screenshots/ under the stable `image` name.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Single source in git: docs/screenshots (GitHub relative links). docker/Dockerfile
// copies it into public/docs/screenshots for the app's /docs/screenshots/* URLs.
const guideImages = path.join(root, "docs", "screenshots");
const capturedDir = path.join(root, "screenshots", "desktop");
const START = "<!-- TUTORIAL:START -->";
const END = "<!-- TUTORIAL:END -->";

export const ROLE_LABELS = {
  everyone: { en: "Everyone (including signed-out visitors)", ja: "全員（未ログインの訪問者を含む）" },
  member: { en: "Workspace member", ja: "ワークスペースメンバー" },
  lead: { en: "Project lead", ja: "プロジェクトリード" },
  owner: { en: "Workspace owner", ja: "ワークスペースオーナー" },
  admin: { en: "System admin", ja: "システム管理者" },
};

/**
 * Ordered tutorial chapters. Each chapter has a representative screenshot and
 * lists every page it explains under `pages` (resolved routes, matching
 * scripts/screenshots.ts ROUTES).
 */
export const CHAPTERS = [
  {
    id: "tutorial-welcome",
    role: "everyone",
    title: { en: "0. Choose your path", ja: "0. 自分の役割を選ぶ" },
    route: "/",
    image: "01-welcome.png",
    alt: { en: "Agile landing page for signed-out visitors", ja: "未ログイン向けの Agile ランディングページ" },
    caption: {
      en: "What you see and can do depends on your role: signed-out visitor, workspace member, project lead, workspace owner, or system admin.",
      ja: "見える画面とできる操作は、未ログイン・メンバー・プロジェクトリード・オーナー・システム管理者で異なります。",
    },
    steps: {
      en: [
        "**Signed-out visitor:** the landing page (/), docs (/docs, /docs/docker), component showcase (/showcase), and the sign-in pages are public; everything inside a workspace needs an invite and sign-in.",
        "**Workspace member:** create and edit tickets, join wiki spaces, run sprints, manage your Day plan, notifications, and personal settings.",
        "**Project lead:** a member with extra rights on one project — its settings, members, releases, and components.",
        "**Workspace owner:** everything a member can do, plus workspace settings, members and invites, integrations, storage, and creating wiki spaces.",
        "**System admin:** runs the whole installation from /admin (users, workspaces, health, audit logs, announcements, and instance settings), with no access to workspace content unless they also have a separate member account.",
        "**Viewer (project role):** listed on a restricted project with read-only access; people with no project listing cannot see a restricted project at all.",
      ],
      ja: [
        "**未ログインの訪問者:** ランディングページ (/)、ドキュメント (/docs, /docs/docker)、コンポーネント一覧 (/showcase)、サインイン画面は公開です。ワークスペース内は招待とサインインが必要です。",
        "**ワークスペースメンバー:** チケットの作成・編集、Wiki の閲覧、スプリントの開始、Day plan・通知・個人設定の管理ができます。",
        "**プロジェクトリード:** 1つのプロジェクトの設定・メンバー・リリース・コンポーネントを管理できるメンバーです。",
        "**ワークスペースオーナー:** メンバーの操作に加え、ワークスペース設定・メンバーと招待・連携・ストレージ・Wiki スペース作成ができます。",
        "**システム管理者:** /admin からインストール全体（ユーザー、ワークスペース、ヘルス、監査ログ、お知らせ、インスタンス設定）を管理します。ワークスペースの閲覧権限は別のメンバーアカウントが必要です。",
        "**閲覧者（プロジェクト権限）:** 制限付きプロジェクトに読み取り専用で登録された人です。登録されていない人は制限付きプロジェクトを一切見られません。",
      ],
    },
    pages: [
      "/",
      "/docs",
      "/docs/docker",
      "/showcase",
      "/no-access",
      "/maintenance",
      "/500",
      "/docs/architecture",
      "/docs/cloudflare",
      "/docs/features",
      "/docs/glossary",
      "/docs/notifications",
      "/docs/runbook",
      "/docs/user-guide",
    ],
  },
  {
    id: "tutorial-sign-in",
    role: "everyone",
    title: { en: "1. Sign in with an email code", ja: "1. メールコードでサインインする" },
    route: "/login",
    image: "02-sign-in.png",
    alt: { en: "Sign-in screen asking for your workspace email address", ja: "メールアドレスを入力するサインイン画面" },
    caption: {
      en: "Sign-in is invitation-only and passwordless: enter your email, then the six-digit code sent to your inbox.",
      ja: "招待制・パスワードレスです。メールアドレスを入力し、届いた6桁のコードを入力します。",
    },
    steps: {
      en: [
        "Open your workspace's Agile address, enter the email address you were invited with, and request a code (/login, /login/code).",
        "Enter the six-digit code from the email. Codes are single-use and expire quickly.",
        "If two-factor authentication is enabled, enter an authenticator code or a recovery code at /login/2fa.",
        "A magic link from /auth/magic/<token> signs you in as an alternative; an expired or used link (/auth/magic/expired) asks you to request a new one.",
      ],
      ja: [
        "ワークスペースの URL を開き、招待されたメールアドレスを入力してコードを要求します (/login, /login/code)。",
        "メールで届いた6桁のコードを入力します。コードは一度きりで短時間で失効します。",
        "二要素認証が有効な場合は /login/2fa で認証アプリのコードまたは復旧コードを入力します。",
        "/auth/magic/<token> のマジックリンクでもサインインできます。失効済みのリンク (/auth/magic/expired) は再発行を案内します。",
      ],
    },
    pages: ["/login", "/login/code?email=owner%40example.test", "/login/2fa", "/auth/magic/magic-demo-token", "/auth/magic/expired"],
  },
  {
    id: "tutorial-invite",
    role: "owner",
    title: { en: "2. Accept an invitation (newcomers)", ja: "2. 招待を受け入れる（新規メンバー）" },
    route: "/invite/screenshot-invite-token",
    image: "03-invite.png",
    alt: { en: "Invitation acceptance screen with name and workspace details", ja: "名前とワークスペースを確認する招待画面" },
    caption: {
      en: "An invite link creates a new account; an existing account must sign in first before accepting.",
      ja: "招待リンクで新規アカウントを作成します。既存アカウントは先にサインインしてから受け入れます。",
    },
    steps: {
      en: [
        "Open the invite link (/invite/<token>) from your invitation email and choose your display name.",
        "If you already have an account, sign in first and accept the invite from your account's workspaces page instead.",
        "Already in another workspace? Use the account workspaces page (/account/workspaces) to switch between them.",
      ],
      ja: [
        "招待メールのリンク (/invite/<token>) を開き、表示名を決めます。",
        "すでにアカウントがある場合は先にサインインし、アカウントのワークスペース画面から参加します。",
        "複数のワークスペースに所属する場合は /account/workspaces で切り替えられます。",
      ],
    },
    pages: ["/invite/screenshot-invite-token", "/account/workspaces"],
  },
  {
    id: "tutorial-workspace",
    role: "member",
    title: { en: "3. Find your way around the workspace", ja: "3. ワークスペースの画面構成を知る" },
    route: "/w/demo",
    image: "04-workspace-home.png",
    alt: {
      en: "Workspace overview with the left navigation rail and project list",
      ja: "左側のナビゲーションとプロジェクト一覧が表示されたワークスペース画面",
    },
    caption: {
      en: "The left rail keeps projects, search, the wiki, meetings, your Day plan, and notifications one click away.",
      ja: "左のレールからプロジェクト・検索・Wiki・会議・Day plan・通知にすぐ移動できます。",
    },
    steps: {
      en: [
        "The workspace picker (/w) lists every workspace you belong to; /w/demo opens its overview, and /w/demo/projects lists its projects.",
        "Open a project (/w/demo/p/DEMO) for its overview, board, backlog, tickets, triage, epics, sprints, roadmap, releases, project docs, calendar, reports, and baselines.",
        "The top bar lets you switch language or theme, open notifications, and reach your account menu.",
        "Workspace reports and the dashboard live at /w/demo/reports and /w/demo/dashboard; a teammate's profile is at /w/demo/people/<userId>.",
      ],
      ja: [
        "ワークスペース選択 (/w) に所属一覧が並び、/w/demo で概要、/w/demo/projects でプロジェクト一覧が開けます。",
        "プロジェクト (/w/demo/p/DEMO) では概要・ボード・バックログ・チケット・トリアージ・エピック・スプリント・ロードマップ・リリース・プロジェクトドキュメント・カレンダー・レポート・ベースラインを扱えます。",
        "上部のバーで言語・テーマ切替、通知、アカウントメニューにアクセスできます。",
        "レポートとダッシュボードは /w/demo/reports と /w/demo/dashboard、メンバーのプロフィールは /w/demo/people/<userId> です。",
      ],
    },
    pages: [
      "/w",
      "/w/demo",
      "/w/demo/projects",
      "/w/demo/p/DEMO",
      "/w/demo/dashboard",
      "/w/demo/reports",
      "/w/demo/p/DEMO/reports",
      "/w/demo/people/00000000-0000-4000-8000-000000000002",
      "/w/demo?view=watching",
      "/w/demo?view=mentions",
      "/w/demo?view=sprints",
      "/w/demo?view=recent",
      "/w/demo?view=starred",
      "/w/demo?view=activity",
      "/w/demo?view=saved",
      "/w/demo/p/DEMO?view=overview",
      "/w/demo/reports?view=cycle",
      "/w/demo/reports?view=time-in-status",
      "/w/demo/reports?view=created-resolved",
      "/w/demo/reports?view=throughput",
      "/w/demo/reports?view=workload",
      "/w/demo/reports?view=sprint-commitment",
      "/w/demo/reports?view=estimate-accuracy",
      "/w/demo/p/DEMO/reports?view=cycle",
      "/w/demo/p/DEMO/reports?view=time-in-status",
      "/w/demo/p/DEMO/reports?view=created-resolved",
      "/w/demo/p/DEMO/reports?view=throughput",
      "/w/demo/p/DEMO/reports?view=workload",
      "/w/demo/p/DEMO/reports?view=sprint-commitment",
      "/w/demo/p/DEMO/reports?view=estimate-accuracy",
    ],
  },
  {
    id: "tutorial-tickets",
    role: "member",
    title: { en: "4. Create and find tickets", ja: "4. チケットを作成・探す" },
    route: "/w/demo/p/DEMO/tickets",
    image: "05-ticket-list.png",
    alt: {
      en: "Project tickets list with filters, status badges, and a create button",
      ja: "フィルターやステータス、作成ボタンが並んだチケット一覧",
    },
    caption: {
      en: "The tickets list is the quickest place to scan, filter, and create work in a project.",
      ja: "チケット一覧は、プロジェクトの作業を確認・絞り込み・作成する最も速い入口です。",
    },
    steps: {
      en: [
        "Open **Tickets** (/w/demo/p/DEMO/tickets) and press **Create ticket** (or **C**); enter a summary, type, and other fields, then save.",
        "Filter by status, assignee, label, or free text; save a frequent filter as a saved view.",
        "Open **Triage** (/w/demo/p/DEMO/triage) for incoming requests and **Epics** (/w/demo/p/DEMO/epics) for the hierarchy.",
        "Use **Search** (/w/demo/search) with a key such as `DEMO-1`, keywords, or filters; results respect project and page permissions.",
      ],
      ja: [
        "**チケット** (/w/demo/p/DEMO/tickets) を開いて **チケットを作成**（または **C**）を押し、概要や種類を入力して保存します。",
        "ステータス・担当者・ラベル・文字で絞り込み、よく使う条件は保存ビューにできます。",
        "**トリアージ** (/w/demo/p/DEMO/triage) で受付中の依頼を、**エピック** (/w/demo/p/DEMO/epics) で階層を確認できます。",
        "**検索** (/w/demo/search) で `DEMO-1` などのキーやキーワードを探せます。結果は権限に従います。",
      ],
    },
    pages: ["/w/demo/p/DEMO/tickets", "/w/demo/p/DEMO/triage", "/w/demo/p/DEMO/epics", "/w/demo/search?q=DEMO-1"],
  },
  {
    id: "tutorial-ticket-detail",
    role: "member",
    title: { en: "5. Collaborate on a ticket", ja: "5. チケットで協力する" },
    route: "/w/demo/tickets/DEMO-1",
    image: "06-ticket-detail.png",
    alt: {
      en: "Ticket detail view showing description, fields, activity, and comment box",
      ja: "説明・項目・履歴・コメント欄が表示されたチケット詳細画面",
    },
    caption: {
      en: "Everything about one piece of work lives on its ticket page: fields, comments, links, watchers, and history.",
      ja: "1つの作業に関する項目・コメント・リンク・ウォッチ・履歴はすべてチケットページにまとまります。",
    },
    steps: {
      en: [
        "Open a ticket by its key (/w/demo/tickets/DEMO-1) and edit status, assignee, priority, due date, estimate, labels, and custom fields.",
        "Write a description or comment; type **@** to mention a teammate or **#** to reference another ticket.",
        "Use the **⋯** menu to link, clone, watch, or archive; the activity trail records every change.",
      ],
      ja: [
        "チケットキー (/w/demo/tickets/DEMO-1) を開き、ステータス・担当者・優先度・期限・見積もり・ラベル・カスタムフィールドを編集します。",
        "説明やコメントで **@** はメンバーメンション、**#** はチケット参照になります。",
        "**⋯** メニューからリンク・複製・ウォッチ・アーカイブができ、変更は履歴に残ります。",
      ],
    },
    pages: ["/w/demo/tickets/DEMO-1"],
  },
  {
    id: "tutorial-board-sprints",
    role: "member",
    title: { en: "6. Plan work on the board and in sprints", ja: "6. ボードとスプリントで計画する" },
    route: "/w/demo/p/DEMO/board",
    image: "07-board.png",
    alt: {
      en: "Kanban board with status columns and draggable ticket cards",
      ja: "ステータス列とドラッグ可能なチケットカードが並んだカンバンボード",
    },
    caption: {
      en: "Drag cards between columns to update status, or group the board by assignee, priority, or epic.",
      ja: "カードを列の間でドラッグしてステータスを更新したり、担当者・優先度・エピックでグループ化を変えられます。",
    },
    steps: {
      en: [
        "**Board** (/w/demo/p/DEMO/board): drag cards between columns or change grouping and filters above the board.",
        "**Backlog** (/w/demo/p/DEMO/backlog): order upcoming work and move tickets into the active sprint.",
        "**Sprints** (/w/demo/p/DEMO/sprints): start a sprint, inspect a single sprint's burndown and scope (/w/demo/p/DEMO/sprints/<id>), and complete it with rollover.",
        "Use **Roadmap** (/w/demo/p/DEMO/roadmap) for the timeline, **Releases** and **Project calendar** for dates, **Project docs** for linked pages, and **Baselines** to compare snapshots.",
      ],
      ja: [
        "**ボード** (/w/demo/p/DEMO/board): カードを列間でドラッグしたり、上部の操作でグループ化・絞り込みを変えます。",
        "**バックログ** (/w/demo/p/DEMO/backlog): 今後の作業を並べ替え、アクティブなスプリントへ移動します。",
        "**スプリント** (/w/demo/p/DEMO/sprints): 開始、個別スプリントのバーンダウン確認 (/w/demo/p/DEMO/sprints/<id>)、完了時のロールオーバーを行います。",
        "**ロードマップ** (/w/demo/p/DEMO/roadmap) でタイムライン、**リリース**・**プロジェクトカレンダー**で日程、**プロジェクトドキュメント**・**ベースライン**で関連資料や比較を確認できます。",
      ],
    },
    pages: [
      "/w/demo/p/DEMO/board",
      "/w/demo/p/DEMO/backlog",
      "/w/demo/p/DEMO/sprints",
      "/w/demo/p/DEMO/sprints/00000000-0000-4000-8000-000000000050",
      "/w/demo/p/DEMO/roadmap",
      "/w/demo/p/DEMO/releases",
      "/w/demo/p/DEMO/docs",
      "/w/demo/p/DEMO/calendar",
      "/w/demo/p/DEMO/baselines",
    ],
  },
  {
    id: "tutorial-day-plan",
    role: "member",
    title: { en: "7. Organize your day and notifications", ja: "7. 一日と通知を整理する" },
    route: "/w/demo/day-plan",
    image: "08-day-plan.png",
    alt: { en: "Personal Day plan with planned work items and notes", ja: "担当作業やメモが並んだ個人の Day plan" },
    caption: {
      en: "Your Day plan collects assigned work so you can decide what to tackle first.",
      ja: "Day plan は自分の担当作業をまとめ、取り組む順番を決めるのに役立ちます。",
    },
    steps: {
      en: [
        "**Day plan** (/w/demo/day-plan): add personal items, reorder, start a timer, and mark work done; open the **Team** tab (/w/demo/day-plan?view=team) to see teammates' focus.",
        "**Notifications** (/w/demo/notifications): mark read, snooze, or archive mentions, assignments, and due reminders.",
      ],
      ja: [
        "**Day plan** (/w/demo/day-plan): 個人項目の追加・並べ替え・タイマー・完了ができ、**チーム**タブ (/w/demo/day-plan?view=team) で仲間の作業も見えます。",
        "**通知** (/w/demo/notifications): メンション・割り当て・期限リマインダーを既読・延期・アーカイブできます。",
      ],
    },
    pages: [
      "/w/demo/day-plan",
      "/w/demo/day-plan?view=team",
      "/w/demo/notifications",
      "/w/demo/day-plan?view=team",
      "/w/demo/day-plan?view=reports",
    ],
  },
  {
    id: "tutorial-meetings",
    role: "member",
    title: { en: "8. Run meetings and action items", ja: "8. 会議とアクションアイテムを扱う" },
    route: "/w/demo/meetings",
    image: "09-meetings.png",
    alt: { en: "Meetings list with date, kind, and linked project", ja: "日付・種類・関連プロジェクトが並んだ会議一覧" },
    caption: {
      en: "Meetings link an agenda wiki page and let you turn action items into tickets.",
      ja: "会議は議事録 Wiki ページと結びつき、アクションアイテムからチケットを作成できます。",
    },
    steps: {
      en: [
        "**Meetings** (/w/demo/meetings) lists upcoming and past meetings; the calendar view is at /w/demo/meetings/calendar.",
        "Create a meeting (/w/demo/meetings/new) with a date, kind, agenda page, and attendees.",
        "Open a meeting (/w/demo/meetings/<id>) to edit outcomes or convert action items into tickets, and use /w/demo/meetings/<id>/edit to change details.",
        "**Places** (/w/demo/meetings/places) shows room bookings and finds free places; **People** (/w/demo/meetings/people) shows leave and availability.",
      ],
      ja: [
        "**会議** (/w/demo/meetings) に予定と過去の会議が並び、カレンダー表示は /w/demo/meetings/calendar です。",
        "/w/demo/meetings/new で日付・種類・議事録ページ・参加者を指定して作成します。",
        "詳細 (/w/demo/meetings/<id>) で結果の記録やアクションアイテムのチケット化ができ、/w/demo/meetings/<id>/edit で編集できます。",
        "**場所** (/w/demo/meetings/places) では予約状況と空き場所を確認し、**メンバー** (/w/demo/meetings/people) では休暇と空き状況を確認できます。",
      ],
    },
    pages: [
      "/w/demo/meetings",
      "/w/demo/meetings/calendar",
      "/w/demo/meetings/places",
      "/w/demo/meetings/people",
      "/w/demo/meetings/new",
      "/w/demo/meetings/00000000-0000-4000-8000-000000000074",
      "/w/demo/meetings/00000000-0000-4000-8000-000000000074/edit",
    ],
  },
  {
    id: "tutorial-wiki",
    role: "member",
    title: { en: "9. Write and publish wiki pages", ja: "9. Wiki ページを作成・公開する" },
    route: "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071",
    image: "10-wiki-page.png",
    alt: {
      en: "Wiki page with title, formatted content, and page actions",
      ja: "タイトル・整形された本文・ページ操作が表示された Wiki ページ",
    },
    caption: {
      en: "Wiki spaces hold team documentation; pages can reference tickets with #KEY chips.",
      ja: "Wiki スペースにはチームのドキュメントを置けます。#キー でチケットへの参照も挿入できます。",
    },
    steps: {
      en: [
        "**Wiki** (/w/demo/wiki) and **All pages** (/w/demo/wiki/pages) show spaces and pages you can read; open a space at /w/demo/wiki/DOCS.",
        "Use the space's **Pages** (/w/demo/wiki/DOCS/pages), **Review** (/w/demo/wiki/DOCS/review), and **Labels** (/w/demo/wiki/DOCS/labels) to organize and verify content.",
        "Create a page, write in the editor (/w/demo/wiki/DOCS/<pageId>/edit), and **Publish**; use **⋯** for watchers, links, print, and version history (/w/demo/wiki/DOCS/<pageId>/history).",
        "Space admins (owners) configure access and templates at /w/demo/wiki/DOCS/settings and /w/demo/wiki/DOCS/settings/templates/<templateId>/edit.",
      ],
      ja: [
        "**Wiki** (/w/demo/wiki) と **すべてのページ** (/w/demo/wiki/pages) に閲覧できるスペースとページが並び、スペースは /w/demo/wiki/DOCS で開きます。",
        "**ページ** (/w/demo/wiki/DOCS/pages)・**レビュー** (/w/demo/wiki/DOCS/review)・**ラベル** (/w/demo/wiki/DOCS/labels) で整理と確認ができます。",
        "ページを作成してエディタ (/w/demo/wiki/DOCS/<pageId>/edit) で書き、**公開** します。**⋯** からウォッチ・リンク・印刷・履歴 (/w/demo/wiki/DOCS/<pageId>/history) が使えます。",
        "スペース管理者（オーナー）は /w/demo/wiki/DOCS/settings とテンプレート編集画面で権限やテンプレートを設定します。",
      ],
    },
    pages: [
      "/w/demo/wiki",
      "/w/demo/wiki/pages",
      "/w/demo/wiki/DOCS",
      "/w/demo/wiki/DOCS/pages",
      "/w/demo/wiki/DOCS/review",
      "/w/demo/wiki/DOCS/labels",
      "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071",
      "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/edit",
      "/w/demo/wiki/DOCS/00000000-0000-4000-8000-000000000071/history",
      "/w/demo/wiki/DOCS/settings",
      "/w/demo/wiki/DOCS/settings/templates/00000000-0000-4000-8000-000000000090/edit",
      "/print/demo/DOCS/00000000-0000-4000-8000-000000000071",
    ],
  },
  {
    id: "tutorial-account",
    role: "everyone",
    title: { en: "10. Personal settings, feedback, and installation", ja: "10. 個人設定・フィードバック・インストール" },
    route: "/account/profile",
    image: "11-account.png",
    alt: {
      en: "Account settings with profile, language, theme, and security options",
      ja: "プロフィール・言語・テーマ・セキュリティの設定画面",
    },
    caption: {
      en: "Your account settings hold your name, avatar, language, theme, 2FA, and calendar feed.",
      ja: "アカウント設定では、名前・アイコン・言語・テーマ・二要素認証・カレンダーフィードを管理できます。",
    },
    steps: {
      en: [
        "**Profile** (/account/profile): update your name, avatar, time zone, language (English / 日本語), and theme (Light / Dark / System).",
        "**Security** (/account/security): enable two-factor authentication, generate recovery codes, and manage active sessions.",
        "**Notifications** (/account/notifications): choose email preferences and copy your personal calendar feed URL.",
        "**Workspaces** (/account/workspaces): see and switch between workspaces; **Feedback** (/feedback) collects installation-wide ideas and bug reports. Use the install prompt to add Agile to your device's home screen.",
      ],
      ja: [
        "**プロフィール** (/account/profile): 名前・アイコン・タイムゾーン・言語（日本語 / English）・テーマ（ライト / ダーク / システム）を変更します。",
        "**セキュリティ** (/account/security): 二要素認証の有効化、復旧コードの発行、セッション管理を行います。",
        "**通知** (/account/notifications): メール設定と個人カレンダーフィードの URL を確認します。",
        "**ワークスペース** (/account/workspaces): 所属一覧の確認と切替、**フィードバック** (/feedback): 改善要望や不具合の投稿ができます。インストール操作で端末のホーム画面に追加できます。",
      ],
    },
    pages: [
      "/account/profile",
      "/account/security",
      "/account/notifications",
      "/account/workspaces",
      "/feedback",
      "/feedback/00000000-0000-4000-8000-0000000000f0",
    ],
  },
  {
    id: "tutorial-owner-settings",
    role: "owner",
    title: { en: "11. Workspace settings (owners)", ja: "11. ワークスペース設定（オーナー向け）" },
    route: "/w/demo/settings/members",
    image: "12-workspace-members.png",
    alt: { en: "Workspace members page with roles and invite controls", ja: "役割と招待操作が並んだワークスペースメンバー画面" },
    caption: {
      en: "Owners manage membership, invites, statuses, types, integrations, storage, and AI.",
      ja: "オーナーはメンバー・招待・ステータス・タイプ・連携・ストレージ・AI を管理します。",
    },
    steps: {
      en: [
        "**Settings → Members** (/w/demo/settings/members) and **Invites** (/w/demo/settings/invites): invite people, change roles, or remove members (removal revokes their grants and tokens).",
        "**Statuses** (/w/demo/settings/statuses) and **Types** (/w/demo/settings/types): define the workflow categories and ticket hierarchy rules.",
        "**Places** (/w/demo/settings/places): owners add, edit and archive bookable rooms; members see them read-only.",
        "**Settings** (/w/demo/settings): workspace name, icon, and general options.",
      ],
      ja: [
        "**設定 → メンバー** (/w/demo/settings/members) と **招待** (/w/demo/settings/invites): 招待、役割変更、削除（権限とトークンも失効します）を行います。",
        "**ステータス** (/w/demo/settings/statuses) と **タイプ** (/w/demo/settings/types): ワークフローとチケット階層ルールを定義します。",
        "**場所** (/w/demo/settings/places): オーナーは予約可能な部屋を追加・編集・アーカイブします。メンバーは閲覧のみです。",
        "**設定** (/w/demo/settings): ワークスペース名・アイコン・全般オプションを変更します。",
      ],
    },
    pages: [
      "/w/demo/settings",
      "/w/demo/settings/members",
      "/w/demo/settings/invites",
      "/w/demo/settings/statuses",
      "/w/demo/settings/types",
      "/w/demo/settings/places",
    ],
  },
  {
    id: "tutorial-owner-integrations",
    role: "owner",
    title: { en: "12. Integrations, storage, and AI (owners)", ja: "12. 連携・ストレージ・AI（オーナー向け）" },
    route: "/w/demo/settings/tokens",
    image: "13-api-tokens.png",
    alt: {
      en: "API token management page showing prefixes and scopes",
      ja: "トークンのプレフィックスとスコープが表示された API トークン画面",
    },
    caption: {
      en: "API tokens expire after 90 days; webhook secrets and automation actors are tied to their creator.",
      ja: "API トークンは90日で失効します。Webhook のシークレットや自動化の実行者は作成者に紐づきます。",
    },
    steps: {
      en: [
        "**API tokens** (/w/demo/settings/tokens): mint a read/write scoped token (shown once, expires after 90 days) and revoke it immediately when no longer needed.",
        "**Webhooks** (/w/demo/settings/webhooks): subscribe to events, rotate the signing secret, ping, and inspect deliveries.\n   - **Inbound endpoints** (same page) connect a git host. Open **Setup and recent deliveries** on an endpoint to see which events to enable and what happened to the last 20 deliveries. A delivery with a wrong secret is not listed; check your git host's own log for it.\n   - Linked branches, commits and pull requests show in a ticket's **Development** panel. CI results are read from GitHub and GitLab. If something is linked to the wrong ticket, anyone who can edit the ticket can remove the link; later events will not add it back.",
        "**Automations** (/w/demo/settings/automations): configure triggers, conditions, actions, and actor; review run history. Project leads can also use this page for rules on the projects they lead.",
        "**Git** (/w/demo/settings/git) connects repositories for two-way sync, and **Workflows** (/w/demo/settings/workflows) defines which status transitions are allowed.",
        "**Storage** (/w/demo/settings/storage) sets attachment quotas; **AI** (/w/demo/settings/ai) connects an optional AI server for drafting, summaries, and project chat.",
      ],
      ja: [
        "**API トークン** (/w/demo/settings/tokens): 読み取り・書き込みスコープ付きトークンを発行（一度だけ表示、90日で失効）し、必要なくなったら即座に失効させます。",
        "**Webhook** (/w/demo/settings/webhooks): イベント購読、署名シークレットのローテーション、ping、配信履歴の確認を行います。\n   - **受信エンドポイント**（同じページ）で Git ホストを接続します。エンドポイントの **Setup and recent deliveries** を開くと有効化すべきイベントと直近 20 件の配信結果が確認できます。シークレットが間違っていた配信は一覧に表示されません。その場合は Git ホスト側のログを確認してください。\n   - リンクされたブランチ、コミット、プルリクエストはチケットの **Development** パネルに表示されます。CI の結果は GitHub と GitLab から読み取られます。誤ったチケットにリンクされている場合は、チケットを編集できる人なら誰でもリンクを削除できます。以降のイベントで再びリンクされることはありません。",
        "**自動化** (/w/demo/settings/automations): トリガー・条件・アクション・実行者を設定し、実行履歴を確認します。プロジェクトリードもこの画面で、担当するプロジェクトのルールを管理できます。",
        "**Git** (/w/demo/settings/git) でリポジトリを接続して双方向同期を行い、**ワークフロー** (/w/demo/settings/workflows) で許可するステータス遷移を定義します。",
        "**ストレージ** (/w/demo/settings/storage) で添付容量を、**AI** (/w/demo/settings/ai) で下書き・要約・プロジェクトチャット用の任意の AI サーバーを設定します。",
      ],
    },
    pages: [
      "/w/demo/settings/tokens",
      "/w/demo/settings/webhooks",
      "/w/demo/settings/automations",
      "/w/demo/settings/git",
      "/w/demo/settings/workflows",
      "/w/demo/settings/storage",
      "/w/demo/settings/ai",
    ],
  },
  {
    id: "tutorial-project-lead",
    role: "lead",
    title: { en: "13. Project settings (leads)", ja: "13. プロジェクト設定（リード向け）" },
    route: "/w/demo/p/DEMO/settings",
    image: "14-project-settings.png",
    alt: {
      en: "Project settings with members, restriction switch, and general options",
      ja: "メンバー・制限スイッチ・全般設定が並んだプロジェクト設定画面",
    },
    caption: {
      en: "A project lead controls the project's access and configuration without workspace-wide rights.",
      ja: "プロジェクトリードはワークスペース全体の権限なしで、そのプロジェクトのアクセスと設定を管理できます。",
    },
    steps: {
      en: [
        "Open **Project settings** (/w/demo/p/DEMO/settings). Settings are organised into tabs — General (name, key, lead), Members, Workflow (workflow per type, cycle automation, triage), Fields, Labels & components, Releases, Templates, Docs, and Danger zone (archive) — kept in the URL (`?tab=members`), so a tab can be linked and reloaded. Edit the name, key, lead, triage assignees, and archive state from the matching tab; leaving a tab with unsaved changes asks first.",
        "List members and grant **lead**, **member**, or **viewer** roles; flip **Restricted project** to limit access to listed people.",
        "Removing the last listed person does not reopen a restricted project; turn the switch off explicitly to open it.",
      ],
      ja: [
        "**プロジェクト設定** (/w/demo/p/DEMO/settings) を開きます。設定はタブ（一般、メンバー、ワークフロー、フィールド、ラベルとコンポーネント、リリース、テンプレート、ドキュメント、危険な操作）に分かれていて、URL（`?tab=members`）に保持されるため、タブへのリンクや再読み込みができます。名前・キー・リード・トリアージ担当者・アーカイブは対応するタブで管理し、未保存の変更があるタブを離れるときは確認が表示されます。",
        "メンバーを登録して **リード**・**メンバー**・**閲覧者** の役割を与え、**制限付きプロジェクト** スイッチでアクセスを制限できます。",
        "最後の登録者を削除しても制限は解除されません。公開するにはスイッチを明示的にオフにします。",
      ],
    },
    pages: [
      "/w/demo/p/DEMO/settings",
      "/w/demo/p/DEMO/settings?tab=members",
      "/w/demo/p/DEMO/settings?tab=workflow",
      "/w/demo/p/DEMO/settings?tab=fields",
      "/w/demo/p/DEMO/settings?tab=labels",
      "/w/demo/p/DEMO/settings?tab=releases",
      "/w/demo/p/DEMO/settings?tab=templates",
      "/w/demo/p/DEMO/settings?tab=docs",
      "/w/demo/p/DEMO/settings?tab=danger",
    ],
  },
  {
    id: "tutorial-admin-overview",
    role: "admin",
    title: { en: "14. System admin overview and health", ja: "14. システム管理者の概要とヘルス" },
    route: "/admin",
    image: "15-admin-home.png",
    alt: { en: "System admin dashboard with installation-wide sections", ja: "インストール全体の項目が並んだシステム管理ダッシュボード" },
    caption: {
      en: "System admins have no workspace membership; /admin is a separate plane for operating the whole installation.",
      ja: "システム管理者はワークスペース membership を持たず、/admin はインストール全体を運用する別の画面です。",
    },
    steps: {
      en: [
        "Sign in with the system admin account and open **System admin** (/admin).",
        "Check **Health** (/admin/health) for database, migrations, storage, and worker status.",
        "System admins can view audit and activity data without reading workspace content; use a separate member account for workspace work.",
      ],
      ja: [
        "システム管理者アカウントでサインインし、**システム管理** (/admin) を開きます。",
        "**ヘルス** (/admin/health) でデータベース・マイグレーション・ストレージ・ワーカーの状態を確認します。",
        "監査やアクティビティは閲覧できますが、ワークスペースの内容は別のメンバーアカウントで開きます。",
      ],
    },
    pages: ["/admin", "/admin/health"],
  },
  {
    id: "tutorial-admin-users",
    role: "admin",
    title: { en: "15. Users and workspaces (system admin)", ja: "15. ユーザーとワークスペース（システム管理者）" },
    route: "/admin/users",
    image: "16-admin-users.png",
    alt: {
      en: "System admin user list with deactivation and 2FA status",
      ja: "無効化・二要素認証の状態が並んだシステム管理者のユーザー一覧",
    },
    caption: {
      en: "Deactivation revokes sessions and API tokens; the last active system admin and self-deactivation are refused.",
      ja: "無効化でセッションと API トークンが失効します。最後のシステム管理者と自身の無効化は拒否されます。",
    },
    steps: {
      en: [
        "**Users** (/admin/users): deactivate or reactivate accounts, inspect 2FA status, and promote/demote system admins (admins hold no memberships).",
        "**Workspaces** (/admin/workspaces): see all workspaces, archive state, and issue email-only owner setup invites.",
      ],
      ja: [
        "**ユーザー** (/admin/users): アカウントの無効化・有効化、二要素認証の確認、システム管理者の昇格・降格（membership は持てません）を行います。",
        "**ワークスペース** (/admin/workspaces): 全ワークスペースの状態を確認し、メールのみのオーナー設定招待を発行します。",
      ],
    },
    pages: ["/admin/users", "/admin/workspaces"],
  },
  {
    id: "tutorial-admin-audit",
    role: "admin",
    title: { en: "16. Audit, activity, and announcements (system admin)", ja: "16. 監査・アクティビティ・お知らせ（システム管理者）" },
    route: "/admin/audit",
    image: "17-admin-audit.png",
    alt: { en: "System admin audit log with actor, action, and timestamp", ja: "実行者・操作・日時が並んだシステム監査ログ" },
    caption: {
      en: "Operational visibility across the installation, without reading tenant content.",
      ja: "テナントの内容を読まずに、インストール全体の操作を確認できます。",
    },
    steps: {
      en: [
        "**Audit** (/admin/audit): review privileged actions such as promotions, deactivations, and token revocations.",
        "**Activity** (/admin/activity): see installation activity summaries, stale tokens, and wiki/storage usage.",
        "**Announcements** (/admin/announcements): post an installation-wide banner or notice.",
      ],
      ja: [
        "**監査** (/admin/audit): 昇格・無効化・トークン失効などの特権操作を確認します。",
        "**アクティビティ** (/admin/activity): 利用状況や古いトークン、Wiki・ストレージの概要を確認します。",
        "**お知らせ** (/admin/announcements): インストール全体に表示するバナーや案内を投稿します。",
      ],
    },
    pages: ["/admin/audit", "/admin/activity", "/admin/announcements"],
  },
  {
    id: "tutorial-admin-settings",
    role: "admin",
    title: { en: "17. Instance settings (system admin)", ja: "17. インスタンス設定（システム管理者）" },
    route: "/admin/settings/images",
    image: "18-admin-settings.png",
    alt: { en: "System admin instance settings for image processing", ja: "画像処理のインスタンス設定画面" },
    caption: {
      en: "Operator-level processing limits and policies shared by every workspace.",
      ja: "すべてのワークスペースで共有される処理上限とポリシーです。",
    },
    steps: {
      en: [
        "**Images** (/admin/settings/images): configure image conversion and size limits.",
        "**Video** (/admin/settings/video): configure server- or client-side compression policies.",
        "**Virus scan** (/admin/settings/virus-scan): toggle ClamAV scanning, fail-closed behaviour, and timeout.",
        "**Reactions** (/admin/settings/reactions): manage the emoji palette available across the installation.",
      ],
      ja: [
        "**画像** (/admin/settings/images): 画像変換とサイズ上限を設定します。",
        "**動画** (/admin/settings/video): サーバー側／クライアント側の圧縮ポリシーを設定します。",
        "**ウイルススキャン** (/admin/settings/virus-scan): ClamAV スキャン、fail-closed、タイムアウトを設定します。",
        "**リアクション** (/admin/settings/reactions): インストール全体で使える絵文字を管理します。",
      ],
    },
    pages: ["/admin/settings/images", "/admin/settings/video", "/admin/settings/virus-scan", "/admin/settings/reactions"],
  },
  {
    id: "tutorial-project-chat",
    role: "member",
    title: { en: "18. Workspace AI chat", ja: "18. ワークスペース AI チャット" },
    route: "/w/demo/chat",
    image: "19-workspace-chat.png",
    alt: {
      en: "Workspace AI chat with history beside the conversation and a project picker",
      ja: "会話の横に履歴とプロジェクト選択肢が表示されたワークスペース AI チャット画面",
    },
    caption: {
      en: "When the workspace enables an AI server, members can chat from the full-screen workspace view or from an Ask AI panel on project, ticket and wiki pages.",
      ja: "ワークスペースで AI サーバーが有効な場合、メンバーは全画面のチャット画面、またはプロジェクト・チケット・Wiki ページの「AI に質問」パネルから対話できます。",
    },
    steps: {
      en: [
        "**AI chat** in the left rail opens `/w/demo/chat` with your chat history beside the conversation. The **project picker** lets you choose a project or **No project**; changing the choice starts a new chat. On project pages, the top bar's **Ask AI** (the cat icon) opens the same chat in a slide-over panel.",
        "On a ticket page or the ticket side panel, **Ask AI** continues your last chat about that ticket and reads the ticket, its comments, parent, children, linked tickets and mentioning wiki pages that you can open. A context chip above the message box lists what is read and lets you remove items. A published wiki page works the same way with its page, open comments, child pages, linked pages and mentioned tickets.",
        "Type `@` in the message box to attach up to five readable tickets or published wiki pages. Ask about blocked work, assignee load or a specific ticket key (for example DEMO-1); replies stream and can be stopped, copied, edited or regenerated.",
        "**New chat** starts a fresh conversation. **History** lists your chats across the workspace, labelled by project, ticket or page; folders are shared across the workspace. Chats are private to their author and are deleted 90 days after the last message; up to 10 pinned chats stay regardless of age.",
      ],
      ja: [
        "左のレールの **AI チャット** で `/w/demo/chat` を開くと、会話の横に履歴が表示されます。**プロジェクト選択** で対象のプロジェクト、または **プロジェクトなし** を選べます。選択を変えると新しいチャットが始まります。プロジェクトページの上部バーにある **AI に質問**（猫のアイコン）でも、同じチャットをサイドパネルで開けます。",
        "チケットの詳細ページまたはサイドパネルの **AI に質問** は、そのチケットについての直近のチャットを引き継ぎ、閲覧権限のあるチケット本体・コメント・親子・関連チケット・言及している Wiki ページを読みます。入力欄の上のコンテキストチップで読み込んだ項目を確認・削除できます。公開済みの Wiki ページでも、ページ本体・未解決コメント・子ページ・リンク先ページ・言及チケットが対象になります。",
        "入力欄で `@` と入力すると、閲覧できるチケットまたは公開済み Wiki ページを最大 5 件添付できます。ブロッカー、担当者の負荷、特定のチケットキー（例: DEMO-1）などについて質問できます。回答はストリーミングされ、停止・コピー・編集・再生成ができます。",
        "**新しいチャット** で会話を始め直せます。**履歴** にはワークスペース全体のチャットがプロジェクト・チケット・ページ名付きで並び、フォルダーはワークスペースで共有されます。チャットは本人だけが参照でき、最後のメッセージから 90 日後に削除されます。ピン留めした最大 10 件は期限を気にせず残せます。",
      ],
    },
    pages: ["/w/demo/chat"],
  },
  {
    id: "tutorial-notes",
    role: "member",
    title: { en: "19. Private notes", ja: "19. プライベートメモ" },
    route: "/notes",
    image: "20-notes.png",
    alt: {
      en: "Private notes with a drag-sorted list beside the editor",
      ja: "ドラッグで並べ替えられる一覧とエディターが並んだプライベートメモ画面",
    },
    caption: {
      en: "Keep personal notes outside workspaces, with wiki formatting but no uploads or sharing.",
      ja: "ワークスペースの外に自分だけのメモを、アップロードや共有なしで Wiki の書式で残せます。",
    },
    steps: {
      en: [
        "**Notes** at the bottom of the rail opens `/notes`, your private notebook outside every workspace. Nobody else can see your notes.",
        "The left column lists your notes in your own order with the title, the first few lines and the last updated date. Drag the grip on a row to reorder; the list saves the new order.",
        "Create a note with **+**, type a title and write with the wiki formatting tools (headings, lists, tables, quotes, code blocks, links and panels). Uploads, diagrams, embeds and shared references are not available.",
        "Press **Save** (or `⌘/Ctrl+Enter`) to store the note; an unsaved draft stays in this browser. Delete asks for confirmation and cannot be undone.",
      ],
      ja: [
        "レール下部の **メモ** で `/notes` を開くと、ワークスペースの外にある自分専用のノートブックが表示されます。他の人はメモを見られません。",
        "左の一覧にはタイトル、冒頭数行、最終更新日が自分の並び順で表示されます。行のグリップをドラッグすると並び替えられ、順序が保存されます。",
        "**＋** でメモを作成し、タイトルと本文を Wiki の書式ツール（見出し、リスト、表、引用、コードブロック、リンク、パネル）で書きます。アップロード、図、埋め込み、共有参照は利用できません。",
        "**保存**（または `⌘/Ctrl+Enter`）で保存されます。未保存の下書きはこのブラウザーに残ります。削除には確認があり、元に戻せません。",
      ],
    },
    pages: ["/notes"],
  },
];

function t(value, locale) {
  return typeof value === "string" ? value : value[locale];
}

// Same rule as headingSlug in lib/docs/render.ts, so links work on GitHub and in /docs.
function headingSlug(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, "")
    .replace(/ /g, "-");
}

function renderTutorial(locale) {
  const ja = locale === "ja";
  const heading = ja ? "## 図解クイックスタート（役割別ガイド）" : "## Illustrated quick-start tutorial (by role)";
  const intro = ja
    ? "未ログインからシステム管理者まで、すべての画面と役割を順に案内します。写真はサンプルワークスペースの実際のアプリです。末尾に全ページの一覧があります。"
    : "Step through every area of Agile, from your first sign-in to system administration, with screenshots from the real sample workspace. A complete page map follows the chapters.";
  const toc = CHAPTERS.map((c) => `  - [${t(c.title, locale)}](#${headingSlug(t(c.title, locale))})`).join("\n");
  const chapters = CHAPTERS.map((c) =>
    [
      `### ${t(c.title, locale)}`,
      "",
      `**${ja ? "対象" : "For"}:** ${ROLE_LABELS[c.role][locale]}`,
      "",
      ...t(c.steps, locale).map((step, index) => `${index + 1}. ${step}`),
      "",
      `![${t(c.alt, locale)}](${ja ? "../" : ""}screenshots/${c.image})`,
      "",
      `*${t(c.caption, locale)}*`,
      "",
    ].join("\n"),
  ).join("\n");
  const mapHeader = ja ? "### 全ページ早見表（役割別）" : "### Complete page map (who can open each page)";
  const mapRows = CHAPTERS.flatMap((c) =>
    c.pages.map(
      (page) => `| \`${page}\` | ${ROLE_LABELS[c.role][locale]} | [${t(c.title, locale)}](#${headingSlug(t(c.title, locale))}) |`,
    ),
  );
  const map = [
    mapHeader,
    "",
    `| ${ja ? "ページ" : "Page"} | ${ja ? "主な対象" : "Primary role"} | ${ja ? "説明" : "Explained in"} |`,
    "| --- | --- | --- |",
    ...mapRows,
  ].join("\n");
  return [START, heading, "", intro, "", toc, "", chapters.trimEnd(), "", map, "", END].join("\n");
}

async function copyFromCaptures() {
  const reportPath = path.join(capturedDir, "report.json");
  let report;
  try {
    report = JSON.parse(await readFile(reportPath, "utf8"));
  } catch {
    throw new Error(`Missing ${reportPath}. Run \`pnpm screenshots\` first.`);
  }
  const results = Array.isArray(report) ? report : (report.results ?? []);
  const byRoute = new Map(results.map((row) => [row.route, row.file]));
  await mkdir(guideImages, { recursive: true });
  for (const chapter of CHAPTERS) {
    const captured = byRoute.get(chapter.route);
    if (!captured) throw new Error(`No captured screenshot for ${chapter.route}; check scripts/screenshots.ts ROUTES.`);
    await copyFile(path.join(capturedDir, captured), path.join(guideImages, chapter.image));
  }
  console.log(`Copied ${CHAPTERS.length} screenshots into docs/screenshots/`);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const check = args.has("--check");
  if (args.has("--from-screenshots") && !check) await copyFromCaptures();

  for (const chapter of CHAPTERS) {
    try {
      await readFile(path.join(guideImages, chapter.image));
    } catch {
      throw new Error(
        `Missing docs/screenshots/${chapter.image}. Run \`pnpm screenshots\` then \`node scripts/update-user-guide-tutorial.mjs --from-screenshots\`.`,
      );
    }
  }

  for (const [file, locale] of [
    [path.join(root, "docs", "user-guide.md"), "en"],
    [path.join(root, "docs", "ja", "user-guide.md"), "ja"],
  ]) {
    const guide = await readFile(file, "utf8");
    const start = guide.indexOf(START);
    const end = guide.indexOf(END);
    if (start === -1 || end === -1 || end < start) {
      throw new Error(`${path.relative(root, file)} must contain ${START} and ${END} markers`);
    }
    const updated = `${guide.slice(0, start)}${renderTutorial(locale)}${guide.slice(end + END.length)}`;
    if (check) {
      if (updated !== guide) {
        console.error(`${path.relative(root, file)} tutorial is out of date; run node scripts/update-user-guide-tutorial.mjs`);
        process.exitCode = 1;
      }
      continue;
    }
    await writeFile(file, updated);
  }
  if (check) {
    if (!process.exitCode) console.log("user guide tutorials are current");
  } else {
    console.log(`Updated docs/user-guide.md and docs/ja/user-guide.md (${CHAPTERS.length} chapters)`);
  }
}

// Only run when executed directly; tests import CHAPTERS.
if (process.argv[1]?.endsWith("update-user-guide-tutorial.mjs")) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
