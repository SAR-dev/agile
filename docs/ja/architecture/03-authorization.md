---
source: architecture/03-authorization.md
source_hash: cee6297b9fce02e2410caaebaab54730f59b2577bccb0f35a0c04992ef445d74
---

# 03 — 認可とテナンシー

認可は **`lib/permissions/can.ts` の `can()` / `assertCan()` という 1 つのヘルパー**と、**2 つの独立した平面**を中心に構築されています。テナント対象の読み取りとすべての変更処理は、現在のセッションまたは API トークンから組み立てられた `Ctx` を通過します。コードから導出された完全な判定ツリーとケイパビリティ一覧は [`docs/permission-tree.md`](../../permission-tree.md) にあります。このパートでは仕組みと、それが成り立つ理由を説明します。

```mermaid
flowchart TB
    subgraph System["システム平面 — /admin, lib/admin/*"]
        SA["users.system_role = 'admin'<br/>CLI でのみ付与、admin_audit に監査記録"]
        SA --> S1["ユーザー: 無効化、セッション失効、2FA リセット、肩書きの設定"]
        SA --> S2["ワークスペース: 作成、オーナー設定、クォータ、アーカイブ／復元"]
        SA --> S3["インスタンス: 画像／動画ポリシー、ClamAV、お知らせ、ヘルス、監査"]
    end
    subgraph Tenant["テナント平面 — /w/[ws]/**"]
        O["owner"] --> O1["workspace:manage, invites, roles,<br/>project:create/archive, space:create,<br/>暗黙のプロジェクトリード、スペース管理者"]
        M["member"] --> M1["MEMBER_ALLOWED（18 アクション）<br/>自身が作成したもののみ削除可"]
        PL["project lead"] --> PL1["project:members/update/archive,<br/>automation:manage（プロジェクト）、<br/>ticket:overrideBlocked、プロジェクト内での削除"]
        PV["project viewer"] --> PV1["project:view, ticket:view,<br/>page:view, attachment:download"]
        SP["space access<br/>none/view/edit/admin"] --> SP1["page:view / page:edit / space:access"]
    end
    SA -. "所属なし<br/>テナント平面では 404" .-> Tenant
```

**平面の分離は厳格です:** システム管理者はワークスペースの所属を持ちません。`loadCtxForUser()` は管理者から所属を除去し、Postgres のトリガー `memberships_no_system_admin` と `users_no_member_promotion` が 2 つの平面の重なりを防ぎます。システム管理者への昇格・降格は CLI のみ（`cli.js promote-admin` / `demote-admin`）で、HTTP や UI の経路は存在しません。

## `Ctx` の組み立て

`lib/permissions/ctx.ts`（`getCtx()` / `loadCtxForUser()`）がリクエストごとにコンテキストを組み立てます:

| `Ctx` のフィールド | 取得元 | 意味 |
| --- | --- | --- |
| `userId` | 検証済みセッション、または API トークンの作成者 | 操作主体の ID |
| `memberships` | **アーカイブされていない** `workspaces` に結合した `memberships` | ワークスペースごとの `owner` または `member` |
| `projectRoles` | このユーザーの `project_members` 行 | 登録済みプロジェクトごとの `lead` / `member` / `viewer`（公開プロジェクトでも有効） |
| `restrictedProjects` | 呼び出し元のワークスペース内で `projects.restricted = true` のプロジェクト | 「制限対象プロジェクトに未登録」と「非制限プロジェクト」を区別するため |
| `archivedProjectIds` | アーカイブ済みプロジェクト | `project:restore` を除き非表示かつ読み取り専用 |
| `systemRole` | `users.system_role` | `user` または `admin`（システム平面のみ） |
| `apiTokenId`, `apiWorkspaceId`, `apiScopes` | `lib/api/auth.ts` | Bearer トークンによるリクエストのみ存在 |

無効化されたアカウントは、すべての経路（Web セッション、API トークン、自動化のアクター、フィード、連携）で所属、プロジェクトの役割、制限対象プロジェクトの集合が**空**になります。アーカイブ済みワークスペースは、オーナーやシステム管理者を含め全員の `memberships` から除外されます。復元はシステム平面の操作です。

`defineAction()`（`app/actions/_define.ts`）は `requireCtx()` を呼びます。検証済みセッションがない場合、または `mfa_pending` が true の場合は `null` を返します。

## 37 のアクション

```mermaid
flowchart LR
    WS["ワークスペースとメンバー<br/>workspace:view · workspace:manage<br/>member:invite · member:remove · member:role"]
    PR["プロジェクト<br/>project:view · project:create<br/>project:members · project:update<br/>project:archive · project:restore"]
    TK["チケット<br/>ticket:view · ticket:create · ticket:edit<br/>ticket:delete · ticket:move · ticket:comment<br/>ticket:overrideBlocked"]
    CM["コメント<br/>comment:create · comment:edit · comment:delete"]
    SP["スプリントとラベル<br/>sprint:create · sprint:manage<br/>sprint:start · sprint:complete · label:manage"]
    AT["添付ファイル<br/>attachment:upload · attachment:download · attachment:delete"]
    WK["Wiki<br/>space:create · space:access<br/>page:view · page:edit"]
    MT["会議と AI<br/>meeting:view · meeting:edit · ai:use"]
    AU["自動化<br/>automation:manage"]
```

**会議はワークスペース単位です:** `meeting:view` と `meeting:edit` には意図的に `projectId` を渡しません。任意のプロジェクトタグはアクセス境界ではなく絞り込み条件だからです。

## `assertCan()` の判定順序

```mermaid
flowchart TD
    Start(["assertCan(ctx, action, resource)"]) --> WS{"ctx.memberships に<br/>resource.workspaceId があるか?"}
    WS -- いいえ --> NF["404 NotFoundError<br/>（存在を一切漏らしません）"]
    WS -- はい --> SCOPE{"scopeAllows(ctx, action)?<br/>read トークン → 6 つの READ_ACTIONS<br/>write トークン → すべて"}
    SCOPE -- いいえ --> F["403 ForbiddenError"]
    SCOPE -- はい --> PROJ{"resource.projectId?"}
    PROJ -- はい --> EPR{"effectiveProjectRole()<br/>owner=lead · 登録済みの役割<br/>制限対象かつ未登録=null<br/>それ以外は member"}
    EPR -- null --> NF
    EPR -- viewer --> VIEW{"action が<br/>PROJECT_VIEW_ACTIONS に含まれるか?"}
    VIEW -- はい --> OK["許可"]
    VIEW -- いいえ --> F
    EPR -- "lead / member" --> RULES["プロジェクトのルール:<br/>lead 専用の設定、自動化、ブロック上書き;<br/>削除 = owner | lead | resource.ownerId;<br/>それ以外は OWNER_ONLY / MEMBER_ALLOWED"]
    RULES --> CHECK{"can() を通過するか?"}
    PROJ -- いいえ --> WSRULES["ワークスペースのルール:<br/>OWNER_ONLY · MEMBER_ALLOWED<br/>削除 = owner | resource.ownerId<br/>Wiki スペース／ページのアクセス"]
    WSRULES --> CHECK
    CHECK -- はい --> OK
    CHECK -- いいえ --> F
```

### 実効プロジェクトの役割

`effectiveProjectRole()`（`can.ts:217-226`）は次の順に解決します:

1. `projectId` がない → `null`（プロジェクトにスコープされない）。
2. リソースのワークスペースのメンバーでない → `null`。
3. ワークスペースの `owner` → 暗黙の `lead`。
4. 呼び出し元に `project_members` 行がある → その登録済みの役割（`lead`、`member`、`viewer`）。
5. プロジェクトが `ctx.restrictedProjects` に含まれ（`projects.restricted = true`）、かつ呼び出し元が未登録 → `null`（不可視）。
6. それ以外 → `member`（ワークスペースの全メンバーが非制限プロジェクトへアクセスできます）。

> **運用上の詳細:** 制限対象プロジェクトから登録済みの最後の 1 人を削除しても、プロジェクトは自動的に再公開され**ません**。ワークスペースのオーナーが制限スイッチを明示的にオフにする必要があります。`projectRoles` / `restrictedProjects` が空の手書きテストコンテキストは、非制限の扱いへフォールバックします。

### Wiki のスペースとページのアクセス

`effectiveSpaceAccess()` と `effectivePageAccess()` は次の順に解決します:

1. ワークスペースの `owner` → `admin`（すべてのページが閲覧・編集可能）。
2. ページが `inheritSpaceAccess = false` で付与行を持つ場合の、事前に解決された `pageAccess` → その付与。
3. このユーザーの `space_members.memberAccess` → その付与。
4. `spaces.defaultAccess` → `none` / `view` / `edit` / `admin`。

| 実効アクセス | `page:view` | `page:edit` | `space:access` |
| --- | --- | --- | --- |
| `none` | 不可 | 不可 | 不可 |
| `view` | 可 | 不可 | 不可 |
| `edit` | 可 | 可 | 不可 |
| `admin` | 可 | 可 | 可 |

### 404 と 403

`assertCan()` は 2 種類の拒否理由を区別します:

- **404 Not found** — 呼び出し元がそのワークスペースに所属していない、アクセス可能な制限対象プロジェクトに登録されていない、またはプロジェクトがアーカイブ済みです。存在は一切漏らしません。
- **403 Forbidden** — リソースは見えるものの、役割、スペースのアクセス権、または API トークンのスコープが不足しています（例: `viewer` がチケットを編集しようとする、メンバーがワークスペース設定へアクセスする）。

**テナントクエリのスコープ規則:** すべてのテナント対象クエリは、クライアントから渡された `workspaceId` ではなく**リソース行**（例: `tickets → projects → workspaceId`）からワークスペースへ結合します。`lib/db/scope.ts` のような近道は存在しません。認可テストでは、未認証の拒否、別ワークスペースへの 404、メンバー／オーナーの挙動、不正な入力を検証します。

![ワークスペースのメンバーと役割](../../screenshots/12-workspace-members.png)
![制限スイッチとプロジェクトの役割を表示したプロジェクト設定](../../screenshots/14-project-settings.png)

## 認可モデルにおける API トークン

`lib/api/auth.ts` が `/api/v1/*` の Bearer トークンを認証します:

```mermaid
sequenceDiagram
    actor Client as スクリプト / 連携
    participant Handler as /api/v1/* ルート
    participant Auth as lib/api/auth.ts
    participant DB as PostgreSQL
    participant Can as can.ts

    Client->>Handler: Authorization: Bearer 256 ビット乱数トークン
    Handler->>Auth: トークンを検証
    Auth->>DB: SHA-256 ハッシュ → api_tokens 行<br/>expires_at, revoked_at を確認
    Auth->>DB: 作成者の「現在の」所属、deactivated_at、<br/>プロジェクトの役割を再解決
    Auth->>Can: apiWorkspaceId + apiScopes に限定された Ctx
    Can->>Can: scopeAllows(): read → 6 つの READ_ACTIONS<br/>write → ユーザーが実行できるすべてのアクション
    alt 拒否
        Can-->>Client: 401 / 403 / 404
    else 許可
        Handler->>DB: ワークスペースでスコープされた操作（レート制限 300/分）
        DB-->>Client: JSON レスポンス
    end
```

トークンは 256 ビットの乱数値で、SHA-256 ハッシュとしてのみ保存され、作成時に 1 回だけ表示され、90 日で期限切れになります。作成と失効には `workspace:manage` が必要で、監査ログに記録され、レート制限は 300 リクエスト／分です。リクエストごとに作成者の所属を再解決するため、作成者をメンバーから外すか無効化するとトークンは即座に無効になります。

## データベースによる安全策とワークスペース外の例外

トリガーは、アプリケーションコードがうっかり破壊してはならない不変条件を強制します:

| トリガー | 保証する内容 |
| --- | --- |
| `memberships_no_system_admin`, `users_no_member_promotion` | システム管理者はワークスペースの所属を持てない |
| `memberships_revoke_access` | 所属を削除すると、プロジェクトの付与、ページ権限、ウォッチが失効する |
| `page_permissions_revoke_watch` | ページのアクセス権を取り消すと、対応するウォッチも削除される |

設計上 `can()` の外に置かれている経路が 2 つあります:

- **`/admin`** は `requireAdmin()` / `requireAdminPage()`（`app/admin/_guard.ts`、`lib/admin/service.ts`）を使用します。
- **`/feedback`** はどのワークスペースにも属しません。`lib/feedback/access.ts` は、サインイン済みのすべてのユーザーに閲覧・投稿・返信・投票を許可し、削除は投稿者またはシステム管理者、投稿ステータスの変更はシステム管理者のみ（監査記録付き）とします。[13 — 個人・フィードバック・システム管理](13-personal-feedback-admin.md) を参照してください。

## 次に読む場所

[04 — データモデルとデータベース規則](04-data-model.md) では、これらの不変条件が PostgreSQL にどのように保存されるかを説明します。
