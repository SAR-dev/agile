---
source: architecture.md
source_hash: 7216fa85206360d6039e2f4aca0d03b790cc495b46da1c322c8c7b8e3a5b9aa8
---

# アーキテクチャ

> **図解で機能ごとに理解したい場合は、[アーキテクチャガイド](architecture/README.md) を参照してください。** 14 のパートに分けて、図・シーケンス図・状態遷移図・スクリーンショットで各機能の仕組みを解説しています。
>
> **コードで検証した完全な製品機能一覧は、[機能一覧](features.md) を参照してください。** ユーザーが実際に利用する領域ごとに整理しています。

Agile は PostgreSQL 16 と S3 互換のオブジェクトストレージをバックエンドとする Next.js 16 + TypeScript アプリケーションです。Server Components が読み取り、Server Actions が書き込みを行い、Route Handlers が認証・ファイル・連携・API を担います。バックグラウンドジョブは独立したワーカーが処理します。運用者はスタックの前面に HTTPS プロキシを配置します。

```text
Browser ──HTTPS/proxy──> Next.js app (Server Components, Server Actions, route handlers)
                          ├── PostgreSQL 16 (data, sessions, full-text search, pg-boss queue)
                          ├── RustFS (private S3-compatible attachment storage)
                          └── Worker (pg-boss: email, digests, cleanup, video, webhooks)
```

アプリは Docker Compose でセルフホストします。公開ポートはループバックアドレスにバインドされ、アプリは `127.0.0.1:4000`、RustFS は `9000`、draw.io は `8081` です。運用者のプロキシが TLS を終端し、アプリのホスト、`files.<DOMAIN>`（S3 署名が有効なままとなるようパスと `Host` は変更しません）、`diagrams.<DOMAIN>` をこれらのポートへ転送します。`TRUST_PROXY=1` は、唯一のイングレスが `X-Forwarded-For` を上書きする場合にのみ設定します。[Docker](docker.md) および [ランブック](runbook.md) を参照してください。

## リポジトリの構成

| パス | 内容 |
| --- | --- |
| `app/w/[ws]/...` | ワークスペースのルート: ホーム、プロジェクト、ボード、バックログ、チケット、スプリント、ロードマップ、レポート、会議、Wiki、チャット、設定 |
| `app/account/...`, `app/admin/...`, `app/notes`, `app/feedback` | アカウント設定、システム管理、プライベートメモ、フィードバックボード |
| `app/login`, `app/invite/[token]`, `app/auth/magic/[token]` | サインインと招待のフロー |
| `app/actions/*` | Server Actions（Zod + `requireCtx` + `authorize` を 1 つの `defineAction` ラッパーで実行） |
| `app/api/*` | Route Handlers: 認証、添付ファイル、アイコン、通知／SSE、連携、ジョブ、`/api/v1`、`/api/mock` |
| `app/showcase`, `app/docs` | コンポーネントカタログと公開ドキュメントビューア |
| `components/shell/*` | アプリシェル（デスクトップ専用）: `AppShell`、`Rail`、`Sidebar`、`Topbar`、`WorkspaceShell`、`nav-items.ts` |
| `components/wiki/editor/*`, `components/wiki/editor-shell.tsx` | 共通 TipTap エディター、ケイパビリティプリセット、ツールバー、スラッシュ／バブルメニュー、カスタムノード |
| `components/ui/*` | 手保守の shadcn スタイルプリミティブ（`ResizeHandle` と `useResizableWidth` を含む） |
| `lib/*` | ドメインサービス（認証、権限、チケット、Wiki、スプリント、AI、検索、通知、ストレージ、メール、フィードバック、メモ） |
| `db/schema/*.ts`, `db/migrations/*` | 21 のスキーマファイルにわたる 91 の Drizzle テーブル。手書きのトリガーと制約を含む 58 の SQL マイグレーション |
| `worker.js`, `migrate.js`, `cli.js` | pg-boss ワーカー、マイグレーションランナー、運用者向けブートストラップ CLI |
| `proxy.ts` | Next ミドルウェア: セキュリティヘッダー、認証ガード |
| `messages/en.json`, `messages/ja.json` | `next-intl` のカタログ |
| `tests/`, `e2e/`, `scripts/screenshots.ts` | Vitest（実 Postgres）、Playwright、スクリーンショット撮影 |

3 つの Compose スタックが `scripts/stack.sh <dev|local|prod>` で 1 台のマシンを共有します: `dev`（サービスはホストのポートで動作し、アプリは `pnpm dev` で起動）、`local`（ソースからビルド）、`prod`（公開済みイメージ）。それぞれ専用の env ファイル、シークレットファイル、ポート、ボリュームを持ちます。

## リクエストのライフサイクル

1. **ミドルウェア**（`proxy.ts`）: CSP などのセキュリティヘッダーを設定し、保護対象のパスにアクセスした未サインインの訪問者を `/login?next=…` へ送ります。
2. **ロケール**（`i18n/request.ts`）: ユーザーの設定、`NEXT_LOCALE` Cookie、`Accept-Language`、英語の順に解決します。URL にロケールのプレフィックスは付きません。
3. **セッション**（`lib/auth/session.ts`）: `__Host-session`（`HttpOnly; Secure; SameSite=Lax`）を読み取ってハッシュ化し、ユーザーを読み込んで無効化と `mfaPending` を確認します。
4. **コンテキスト**（`lib/permissions/ctx.ts`、`getCtx()`）: `userId`、ワークスペースの所属、プロジェクトの役割、制限対象プロジェクトの集合、システム上の役割を持つ `Ctx` を組み立てます。API ベアラートークンは、1 つのワークスペースと `read`／`write` スコープに限定された閉じたコンテキストを生成します。
5. **認可**（`lib/permissions/can.ts`）: `assertCan()` が唯一のゲートです。すべてのテナント対象クエリはコンテキストでスコープされ、ワークスペースはクライアントの入力ではなくリソース側から結合されます。
6. **バリデーション**: アクション、ルート、サービスの各境界で Zod スキーマを適用します。TipTap JSON には構造的な検証（`lib/editor/validate-content.ts`）を行います。
7. **変更処理**: 複数行にまたがる操作はトランザクション内で実行します。アクティビティや通知の副作用は本体の書き込みに続けて行い、必要に応じてページを再検証します。
8. **ログ出力**: `lib/log-safe.ts` がログのプロパティを許可リストで絞り、クエリ値・プロンプト・シークレットがサーバーログに残らないようにします。

### 設定

`lib/env.ts` が実行時設定を Zod で一度だけ解析します。本番環境では、`AUTH_SECRET`、`TOTP_ENC_KEY`、`AI_ENC_KEY`、`JOB_SECRET`、または公開済み RustFS 認証情報に開発用の既定値が設定されていると起動を拒否します。スクリプト、マイグレーション、ワーカー、テストツールは運用変数を `process.env` から直接読み取ります。全項目の一覧は [環境変数](../env.md) を参照してください。

## 認証と ID

- **招待制:** 公開サインアップはありません。アカウントはワークスペース招待の受け入れ、または `cli.js create-workspace` / `promote-admin` によって作成されます。
- **パスワードレスサインイン:** `/login` が 6 桁のメールコードまたはマジックリンクを送信します。コードとリンクは HMAC ハッシュ化され、使い捨て・短期有効で、Postgres（`login_codes`、`rate_limits`）でレート制限されます。`lib/auth/crypto.ts` は `codeHash`、`recoveryHash`、`sha256Hex`、`newToken` および AES-256-GCM によるシークレット暗号化を提供します。
- **任意の 2FA:** TOTP シークレットは `TOTP_ENC_KEY` で暗号化し、使い捨てのリカバリーコードを併用します。登録時には 2FA のエンドポイントのみに制限された `mfa_pending` セッションが作られます。システム管理者の 2FA は任意で、`cli.js setup-admin-2fa` により事前登録できます。
- **セッション:** ハッシュ化して `sessions` に保存し、デバイス情報と失効状態を保持します。`/account/security` で一覧表示と失効を行えます。
- **任意の OIDC SSO:** `OIDC_ISSUER_URL`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET` が設定されると、`lib/auth/oidc.ts` が認証コードフローを実行し、JWKS で検証した ID トークンとタイムアウト付きのフェッチを使います。SSO 初回サインインでは所属を持たないユーザーが作成され、ワークスペースへのアクセスには引き続き招待が必要です。
- **無効化:** ユーザーは削除せず無効化します。無効化によりセッションと API トークンは即座に失効します。

## 認可モデル

2 つの独立した平面があります:

| 平面 | 範囲 | アクセス |
| --- | --- | --- |
| **システム平面** | `/admin`、`lib/admin/*` | `users.system_role = 'admin'` のみ。CLI で付与し、`admin_audit` に監査記録を残します |
| **テナント平面** | ワークスペース、プロジェクト、チケット、Wiki | 所属に基づきます。システム管理者は所属を持たず、この平面では外部者です |

`Ctx` は `memberships`（`owner`／`member`）、`projectRoles`（`lead`／`member`／`viewer`）、`restrictedProjects`、`systemRole`、および任意の API トークンスコープ（`apiWorkspaceId`、`apiScopes`）を保持します。`can()` は `workspace:view`、`workspace:manage`、`project:view`、`ticket:create`、`ticket:move`、`comment:edit`、`page:view`、`page:edit`、`space:access`、`sprint:start`、`attachment:upload`、`ai:use`、`member:role` など 37 のアクションを公開します。

主なルール:

- プロジェクトは、ワークスペースの全メンバーに公開されます。ただし `projects.restricted` が有効な場合は、登録されたユーザー（および暗黙のリードとしてのワークスペースオーナー）のみがアクセスできます。
- Wiki スペースでは、スペースの既定値と明示的な付与を組み合わせて `none`／`view`／`edit`／`admin` を定め、ページ単位の権限を追加できます。
- 閲覧できないリソースには **403 ではなく 404** を返し、存在を漏らしません。API トークンは 256 ビットの乱数値で、SHA-256 ハッシュとして保存され、`can()` の内部に閉じ込められ、リクエストごとに現在の所属で再検証され、レート制限（300/分）されます。
- データベーストリガー `memberships_no_system_admin` と `users_no_member_promotion` が平面の分離を保証し、`memberships_revoke_access` と `page_permissions_revoke_watch` が所属変更時に付与とウォッチを削除します。

判定ツリーの詳細は [permission-tree.md](../permission-tree.md) にあります。

## データモデル

PostgreSQL 16 を使用し、`citext`（大文字小文字を区別しないメールアドレス）と `pg_trgm`（trigram インデックス）を利用します。21 のスキーマファイルに 91 テーブル、58 のマイグレーションがあります。Drizzle がスキーマ SQL を生成し、手書きのマイグレーションで拡張機能、生成 `tsvector` 列、GIN インデックス、部分ユニークインデックス、CHECK 制約、トリガーを追加します。

### 規約

- **キー:** `uuid("id").primaryKey().defaultRandom()`。結合テーブルは複合主キーを使います。公開リソースに serial や整数 ID は使いません。
- **タイムスタンプ:** `timestamp(..., { withTimezone: true })` と `defaultNow()`。更新可能なテーブルには `set_updated_at()` トリガーが管理する `updated_at` があります。
- **メールアドレス:** `citext` カスタム型を使い、常に小文字で保存します。
- **リッチテキスト:** `jsonb` と、同一トランザクション内で書き込むプレーンテキストの双子カラム（`description_text`、`body_text`、`content_text`）を併用します。
- **順序付け:** `rankText` カスタム型と `lib/rank.ts` の `rankBetween()` による `rank text COLLATE "C"`（分数インデックス）。移動は 1 行の更新だけで済み、一覧全体の番号を振り直しません。
- **論理削除:** チケット、コメント、ページ、ページコメント、添付ファイル、作業ログは `deleted_at` を使います。通常の読み取りは `isNull(deletedAt)` で絞り込み、アプリ側でこれらの行を物理削除することはありません。
- **外部キー:** 作成者・操作者への参照は `ON DELETE RESTRICT`、ワークスペースおよびプロジェクトの子レコードはカスケード削除です。ユーザーは削除せず無効化します。

### テーブルグループ

| ドメイン | スキーマファイル | 主なテーブル |
| --- | --- | --- |
| 識別情報 | `identity.ts` | `users`, `user_settings`, `sessions`, `login_codes`, `recovery_codes`, `invites`, `rate_limits` |
| ワークスペース | `workspaces.ts` | `workspaces`, `memberships`, `stars`, `announcements`?（`announcements.ts` 内） |
| プロジェクト | `projects.ts` | `projects`, `project_members`, `statuses`, `ticket_types`, `workflows`, `workflow_statuses`, `workflow_transitions`, `workflow_assignments`（`workflows.ts`）, `labels`, `project_fields`, `project_components`, `project_releases`, `project_templates`, `ticket_templates`, `saved_filters`, `api_tokens`, `integration_endpoints` |
| チケット | `tickets.ts` | `tickets`, `ticket_events`, `ticket_links`, `ticket_watchers`, `ticket_labels`, `checklists`, `worklogs`, `baselines`, `ticket_dev_links` |
| コメントと添付ファイル | `comments.ts`, `attachments.ts` | `comments`, `comment_reactions`, `attachments` |
| スプリント | `sprints.ts` | `sprints`, `sprint_ticket_history` |
| Wiki | `wiki.ts` | `spaces`, `space_members`, `pages`, `page_versions`, `page_drafts`, `page_comments`, `page_reactions`, `page_permissions`, `page_backlinks`, `page_labels`, `page_templates` |
| 会議 | `meetings.ts` | `meetings`, `meeting_attendees`, `meeting_action_items`, `meeting_reminders`、`places`（`places.ts`）。`meetings_set_booking` トリガーが予約区間を書き込み、排他制約 `meetings_place_no_overlap`（`btree_gist`）が重複を拒否します。繰り返し会議は `meeting_recurrences` のルール1件と、回ごとの通常の `meetings` 行で構成されます。`member_leave`（`leave.ts`）は各メンバーの終日の休暇を保持します |
| 通知 | `notifications.ts` | `notifications`, `notification_prefs` |
| AI | `ai.ts`, `ai-chat.ts` | `workspace_ai_settings`, `ai_chats`, `ai_chat_messages`, `ai_chat_folders`, `ai_chat_files`, `ai_chat_references` |
| 個人用 | `day-plan.ts`, `notes.ts` | `work_plan_items`, `work_sessions`, `notes` |
| フィードバック | `feedback.ts` | `feedback_posts`, `feedback_replies`, `feedback_votes`, `feedback_photos` |
| 管理／運用 | `admin.ts`, `settings.ts`, `api.ts`, `import.ts` | `admin_audit`, `instance_settings`, `webhook_subscriptions`, `webhook_deliveries`, `automation_rules`, `integration_deliveries` |

### データベースが強制するルール

- プロジェクトごとのアクティブスプリントは 1 つまで（部分ユニークインデックス）。
- 階層の整合性は `tickets_validate_parent`、`ticket_types_validate_children`、`tickets_validate_workspace`。`tickets_resolved_at` が解決日時を設定し、`statuses_sync_resolved_at` がステータス遷移と同期します。
- `comments_validate_reply` と `page_comments_validate_reply` は返信の深さを 1 段に制限します。
- `pages_validate_parent` はページを所属スペースのツリー内に保ち、`sprint_ticket_history_live_ticket` は履歴行を保護します。
- `ticket_labels_validate_project`、添付ファイルの単一親 CHECK 制約、`relates` リンクの正規順序 CHECK 制約、`notes_title_length_check`。
- `memberships_no_system_admin`、`users_no_member_promotion`、`memberships_revoke_access`、`page_permissions_revoke_watch`。
- `notes_set_updated_at` はタイトルまたは本文が変更されたときだけ発火するため、ドラッグによる並び替えでは表示日時が変わらず、保留中の保存の `expectedUpdatedAt` も無効になりません。

### クエリのルール

- すべてのテナント対象クエリは、クライアント入力ではなくリソースからの結合によってワークスペースにスコープされます。`lib/db/scope.ts` のような近道は存在しません。
- 複数行の書き込みと「読み取ってから書き込む」操作はトランザクション内で実行します。
- 一覧はページングし（`(created_at, id)` または `rank` のカーソル）、必要な列だけを選択し、結合または Drizzle のリレーショナルクエリで N+1 を回避します。ボード、バックログ、チケット、エピック、検索は有界なウィンドウを使います（1 画面あたり 50 チケット、1 プロジェクトあたり最大 500 件のアクティブチケットに対応）。
- 全文検索は生成 `tsvector` 列（`simple` 設定）と GIN・`pg_trgm` インデックスを使用します。日本語本文のマッチングは trigram インデックス付きの `ILIKE` にフォールバックします。`ENG-42` のようなチケットキーは全文検索ではなく、プロジェクトキーと番号への直接検索で解決します。

## ドメインのフロー

### コメントスレッド

チケットと Wiki ページのルートコメントは、`resolved_at` で閉じ、返信で再開できます。既定の一覧は未解決のスレッドと `closedCount` を返し、閉じたスレッドは開示を開いたときに別のページング付き読み取りで取得します。

オブジェクトごとに 1 件のルートコメントを要約として固定できます。固定時は親行をロックして同時固定の衝突を防ぎ、固定済みコメントを閉じたり削除したりすると固定が解除されます。チケットのクローズ・再オープン・固定・固定解除のイベントは、ホームとプロジェクトのアクティビティフィードから除外されます。

### 添付ファイル

アップロードは 2 段階です。署名付き PUT を要求して RustFS へバイト列を直接アップロードし、その後に確認（サイズ、MIME スニッフィング、実行ファイルのブロック、容量制限、ClamAV によるウイルススキャン、ready 状態への変更）を行います。`attachments` は単一の親（チケット、コメント、ページ、会議）を強制します。説明文の画像は署名付き URL や外部ホストではなく `/api/attachments/<id>/download` を参照するため、保存済みドキュメントが無効になることはありません。ダウンロード時は権限を確認し、有効期限の短い署名付き URL へリダイレクトします。システム管理者は `/admin/settings/images` でコンテキストごとの画像ポリシーとウイルススキャン（既定では fail-closed）を設定します。動画の圧縮はワーカーで実行します。

### チケットとスプリント

チケット番号は作成トランザクション内で `projects.next_ticket_number` をインクリメントして前の値を返すことで割り当てられ、同時作成でも重複なく連番のキーが生成されます。親ルールは `epic`、`epic_child`、`subtask` を区別し、ワークフロールールで遷移・必須項目・ブロッカーを強制できます。親をアーカイブすると、生存している子が切り離され（サブタスクは先に切り離す必要があります）、`parentId` のイベントが記録されます。

ステータスの移動は、`update()`（`lib/tickets/transition-guard.ts`）でチケットのワークフローに照らして確認します。ワークフローは、プロジェクトとタイプへの割り当て、プロジェクトへの割り当て、ワークスペースの既定の順に決まります。既定のワークフローの作成、新しいステータスの追加、新しいプロジェクトへのタイプ別ワークフローの割り当ては、トリガーが行います。ワークフローと割り当ては画面から編集します（`lib/workspaces/workflows.ts`）。チケットが取り残される変更にはステータスの対応付けが必要で、同じトランザクションでチケットを移動します（`workflow-mapping.ts`）。ボードの列はプロジェクトのワークフローから作ります（`project-statuses.ts`）。既定とタイプ別のワークフローは「ステータス」ページの順に従います。`status_transitions` は予備として 1 リリースの間残します。書き込む画面はなくなり、タイプ別ワークフローの編集は書き戻されません。

スプリントは作成・開始・完了・繰り越しに対応します。`sprint_ticket_history` はチケットがスプリントから出るたびに区間を閉じるため、バーンダウン、スコープ変更、コミットメント、繰り越しは推測ではなく履歴とステータスイベントから算出されます。

### Wiki

スペースにはネストしたページを置き、ACL、下書き、公開、不変の版履歴、復元、テンプレート、ラベル、バックリンク、リアクションを備えます。公開はベース・現在・受信下書きの 3 方向ブロック単位マージ（`lib/wiki/merge.ts`）です: 無関係な編集は統合され、同一の変更はまとめられ、競合したブロックは手動解決のための競合パネルになります。`page_backlinks` は版のコミットと同じトランザクション内で書き換えられます。ページリンクは対象 ID のみを保存するため、名前変更や移動でリンクが壊れず、保存本文に権限のないタイトルが残ることもありません。サイドバーのページツリーは軽量なペイロードを使い、300 ページを超えると子要素を遅延読み込みします。

### 検索とナビゲーション

`lib/search/*` は `tsvector` 全文一致、日本語向け trigram `ILIKE` フォールバック、絞り込み条件を組み合わせます。`⌘K` でチケット・ページ・アクションを横断するコマンドパレットを開きます。ナビゲーションの状態（フィルター、タブ、ビュー）は URL に保持されます。

### 通知とジョブ

通知は Postgres に書き込み、`/api/notifications/stream` の SSE でベストエフォート配信し、メールや日次ダイジェストのジョブを起動できます。`worker.js` は 13 種類の pg-boss ジョブハンドラーを起動します: `email.send`、`email.catchup`、`notification.digest`、`cleanup.expired`、`cleanup.attachments`、`video.process`、`webhook.deliver`、`meeting.reminders`、`sprint.cycles`、`automation.due_scan`、`automation.schedule`、`git.backfill`、`git.comment`。セルフホスト環境では `JOB_DISPATCH=boss` を使い、サーバーレス環境では `sweep` を設定して `JOB_SECRET` または `CRON_SECRET` で `/api/jobs/*` の cron エンドポイントを呼び出します。メール配信はベストエフォートで、失敗時はコードやトークンを含めずにログへ記録し、リクエスト自体は失敗させません。

### AI とチャット

ワークスペースは OpenAI 互換のプロバイダーを 1 つ設定できます。API キーは `AI_ENC_KEY` で暗号化され、UI では書き込み専用です。AI の下書きはユーザーが手動で挿入するプレビューであり、自動保存されません。

ワークスペースのチャットは `/w/[ws]/chat` にあり、履歴の横に全画面の会話、プロジェクト画面にはスライドオーバーのパネルを表示します。チャットはプロジェクト、チケット、Wiki ページ、またはプロジェクトなしに紐づけられます。`lib/ai/*` は質問ごとに、チャットの対象（チケット、コメント、関連項目、言及している Wiki ページ、またはページ、コメント、子・リンク先ページ、言及しているチケット）と最大 5 件の `@` 参照からコンテキストを組み立て、それぞれ閲覧者のアクセス権を確認し、`token-limit.ts` で上限を設けます。質問と回答は作成者に限られ、プレーンテキストで保存され、固定していないチャットはユーザー、ワークスペース、プロジェクトごとに最大 50 件（固定したチャットは別に最大 10 件）まで保持され、最終メッセージから 90 日後または所属の終了時に削除されます。チャットファイル（テキストは常に可、PDF と画像はワークスペースオーナーが各スイッチを有効にした場合のみ）は非公開で、容量制限の対象となり、スキャンされます。

**アプリのヘルプ。** すべてのチャット（プロジェクト、プロジェクトなし、チケット、ページ）で、アプリ自体に関する質問に回答できます。`lib/ai/app-docs.ts` は、ユーザーガイド（閲覧者の言語）と `behavior-reference.md` を、見出しごと、およびガイドのラベル付き箇条書きごとのセクションに分割し、キーワードで質問と照合します。日本語の用語リストにより、日本語の質問でも英語のみのリファレンスを参照できます。一致したセクションは、16,000 文字のコンテキストのうち 4,000 文字以内で、`<app_docs>` タグに入れて質問と一緒に送信し、それぞれにガイドの該当セクションへの絶対リンク（`APP_URL` から生成）を付けます。残りの文字数はプロジェクトまたは対象のコンテキストに使います。システムプロンプトには、質問者のワークスペースとプロジェクトでの役割を記載します。`next.config.ts` は 3 つのファイルをスタンドアロンビルドに含めます。

### 受信 Git イベントと自動化

`app/api/integrations/[provider]` が署名を検証し、ペイロードを正規化（`lib/integrations/normalize.ts`）して冪等に保存（`lib/integrations/process.ts`）したうえで、自動化を実行します。`pr.merged` をトリガーするのはマージを行った配信のみです。CI 結果はコミット SHA で照合してチェックごとに保存されます。リンク解除時は `ticket_dev_links.removed_at` が設定され、後続のイベントでもリンクを復元せず自動化も実行しません。`integration_deliveries` はエンドポイントごとに検証済みの直近 20 件の配信を保持します。送信 Webhook は HMAC 署名付きで再試行を行い、チャット通知は Slack、Discord、Teams 互換の宛先を対象とします。

### 個人データとフィードバックボード

一日の計画、チームビュー、プライベートメモはユーザーごとのデータで、共有されません。一日の計画はワークスペース単位でスコープされ、`/notes` のメモはユーザーごとに 1 つのグローバルなノートブックで、`rank` による順序付けとテキスト・書式エディター（`notes` ケイパビリティプリセット、アップロードや埋め込みは不可）を備えます。`/feedback` はすべてのワークスペースの外にあるインスタンス全体のボードで、サインイン済みユーザーが閲覧・投稿・投票でき、投稿者は自分の内容を削除でき、システム管理者は投稿の削除やステータス変更（監査記録付き）を行えます。フィードバック画像は、添付ファイルがワークスペースを必要とするため専用のテーブルを使います。

## API の種類

| 種類 | 目的 |
| --- | --- |
| Server Actions（`app/actions/*`） | ほとんどの書き込み処理。`defineAction` が Zod で解析し、セッションを必須とし、`authorize` コールバックを適用して `ActionResult` を返します |
| 認証・ファイルの Route Handlers | ログインコード、マジックリンク、2FA、OIDC、ログアウト、セッション管理、添付ファイルとアイコンのアップロード／ダウンロード、アバター、カレンダー `.ics` フィード |
| `/api/v1/*` | `/api/v1/openapi.json` で文書化されたワークスペース単位の REST API: プロジェクト、チケットとステータス遷移、スプリント、検索、Wiki の読み取り、API トークン管理 |
| `/api/jobs/*` | `JOB_SECRET` / `CRON_SECRET` で認可される cron 起動のスイープ用エンドポイント |
| `/api/health` | データベース、マイグレーション、ストレージを検査します。外部の稼働監視対象 |
| `/api/mock/[...path]` | デモ・スクリーンショット・テスト向けの読み取り専用フィクスチャ API。`ALLOW_MOCK_API=1` でない限り本番では無効。[モックフィクスチャ API](../mock-api.md) に記載 |

## フロントエンドのアーキテクチャ

- **シェル:** `app/w/[ws]/layout.tsx`、`app/account/layout.tsx`、`app/admin/layout.tsx`、`app/notes/layout.tsx` が `WorkspaceShell` を 1 回だけ描画し、画面遷移をまたいでレール、サイドバー、トップバー、ベル、コマンドパレットを維持します。`components/shell/nav-items.ts` がレールとサイドバーのすべての項目（ラベルキー、アイコン、アクティブ判定ルール）を管理します。文字列キーのアイコンマップや先頭文字のフォールバックを作らないでください。
- **Warm Paper:** ライト・ダーク・システム各テーマのトークンは `app/globals.css` にあり、コンポーネントはトークンクラスのみを使います。コントロールは 32px、角丸は 8px、フォントは IBM Plex Sans/Mono と CJK システムスタックです。色はステータス、優先度、タイプの表現に限って使用します。`.claude/skills/design-system/SKILL.md` を参照してください。
- **エディター:** すべてのリッチテキスト画面が TipTap の拡張機能一覧と `.wiki-prose` スタイルを共有します。`capabilities.ts` は 3 つのプリセット（`full`、`notes`、`comment`）とホスト側のケイパビリティ（`upload`、`searchTickets`、`searchMembers`、`searchPages`、`fetchLinkEmbed`、`ai`）を定義します。ツールバーとメニューは `featureEnabled` を参照し、ケイパビリティが無い場合は無効なボタンを置かずに操作を隠します。
- **ページ:** コンテンツのみを記述し、`ShellBreadcrumb` から始めます。ストリーミング対象のセグメントには `loading.tsx` のスケルトンを置き、レイアウトでは参照を `Suspense` と `ShellSkeleton` で包みます。`app/loading.tsx` と `app/w/loading.tsx` はエリア間の移動中にも表示されるため、`AreaLoading` を経由し、サインイン後の画面が移動先の場合は `ShellSkeleton` を描画します。シェルを使うエリアを追加するときは、そのパス一覧にも追加してください。新しい UI コンポーネントは、どのルートでも使う前に `/showcase` で静的なバリエーションから始めます。

## テストと CI

- **Vitest**（`pnpm test`）は専用の実 Postgres データベース `app_test` と RustFS バケットに対して実行します。データベースのモックは使いません。`tests/global-setup.ts` が未適用のマイグレーションを適用し、`tests/factories/*` が `createUser`、`createWorkspace`、`createProject`、`createTicket`、`createSprint`、`resetTestDb` を提供します。認可テストでは未認証の拒否、別ワークスペースへの 404、メンバー／オーナーの挙動、不正な入力を検証します。カバレッジは V8 で、パスごとのラチェットと README のテスト統計表に連動する JSON レポーターを使います。
- **Playwright**（`pnpm e2e`）はローカルで本番ビルド、シード済みの `app_e2e` データベース、Mailpit、ワーカーに対して実行します。CI では依存関係の監査、Biome、typecheck、マイグレーション・スキーマ・コード健全性のチェック、Vitest、Docker イメージのスモークテスト、スクリーンショットジョブ、バックアップと復元の往復確認を含む Compose の起動テストを実行します。Playwright スイートはローカルのみです。
- **スクリーンショット**（`pnpm screenshots`）は `scripts/screenshots.ts` にある全ページと全 `?tab=` / `?view=` 表示を 1280×900 で撮影します（[スクリーンショット](user-guide.md#スクリーンショット)を参照）。`scripts/update-user-guide-tutorial.mjs --from-screenshots` が両言語の図解チュートリアルを更新します。

## 運用

エラー報告は任意です。`SENTRY_DSN` を設定すると、`instrumentation.ts`、`lib/logger.ts` のフック、`worker.js` のロガーのフックが、`lib/jobs/error-reporting.mjs` を通して秘匿処理済みのエラーを送ります（[ランブック](runbook.md#エラー報告) を参照）。

リリースでは `ghcr.io/<owner>/<repo>:<tag>` を公開し、配備バンドルを `/deploy` に置きます。マイグレーションは `app` と `worker` を再起動する前に、1 回限りのコンテナで手動適用します。アプリ起動時の自動マイグレーションに依存しないでください。ブルー／グリーン配備は `scripts/deploy-blue-green.sh` から利用でき、切り替え時の破壊的なマイグレーションは禁止されています。夜間の Postgres ダンプと RustFS 同期はホスト側でスケジュールし、毎月のリストアテストで検証します。配備、バックアップ、リストア、ロールバックの手順は [ランブック](runbook.md) を参照してください。

## 対象外とするもの

公開サインアップ、ワークスペースデータのオフライン編集、リアルタイム共同編集、ネイティブモバイルアプリ、ワークスペースごとのブランディング、組み込み AI プロバイダー、プラグインマーケットプレイス、ユーザーごとの行動追跡は、意図的にスコープ外としています。

## どこから手を付けるか

| 変更内容 | 開始場所 |
| --- | --- |
| 新しいページやルート | `app/w/[ws]/...`、`components/shell/nav-items.ts`、`scripts/screenshots.ts` |
| チケットの挙動 | `lib/tickets/*`、`components/tickets/*` |
| 権限 | `lib/permissions/can.ts`（およびテスト） |
| データベーススキーマ | `db/schema/*`、`db/migrations/*` に新しいマイグレーション |
| 認証とセッション | `lib/auth/*`、`app/api/auth/*` |
| AI 機能 | `lib/ai/*`、`app/actions/ai.ts`、`components/projects/*` |
| UI のスタイル | `components/ui/*`、`.claude/skills/design-system/SKILL.md` |
| デプロイ | [Docker](docker.md)、[ランブック](runbook.md) |
