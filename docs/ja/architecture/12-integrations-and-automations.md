---
source: architecture/12-integrations-and-automations.md
source_hash: a8caece7d8bfa6b664632b42ff3ada704d3a88a80c41a8cb72d572f73a2736eb
---

# 12 — 連携、ウェブフック、自動化

Agile は、**署名付きの送信ウェブフック**で外部へ接続し、**検証済みの Git/CI 受信エンドポイント**と**汎用 HMAC エンドポイント**で外部からイベントを受け入れます。受信イベントは開発リンクを書き込み、**自動化ルール**を起動します。送信配信はキューに登録され、署名されて再試行されます。REST API（`/api/v1`）は、スクリプト向けにワークスペース単位でスコープされたトークンアクセスを提供します。

![API トークン管理: プレフィックスとスコープ](../../screenshots/13-api-tokens.png)

## 受信イベントのパイプライン

```mermaid
flowchart TD
    In["POST /api/integrations/[provider]<br/>github | gitlab | generic"] --> Size["MAX_BODY_BYTES = 1 MB<br/>+ IP レート制限 300/min"]
    Size --> Endpoints["enabledEndpointsForProvider(provider)<br/>有効なワークスペース + 有効な作成者の所属"]
    Endpoints --> Sig["signatureMatches(rawBody, secret)<br/>GitHub HMAC-SHA256<br/>GitLab トークン · 汎用 HMAC またはトークン<br/>定数時間比較"]
    Sig --> One{"一致したシークレットは<br/>ちょうど 1 つか?"}
    One -- いいえ --> U401["401 Unauthorized"]
    One -- はい --> Payload["parsePayload (JSON または GitHub フォーム)<br/>ワークスペースは URL ではなくシークレットにより証明"]
    Payload --> Receipt["deliveryIdFor(headers/payload)<br/>INSERT webhook_receipts ON CONFLICT DO NOTHING"]
    Receipt --> Dup{"新しいレシートか?"}
    Dup -- いいえ --> Dedup["200 {ok:true, deduplicated:true}"]
    Dup -- はい --> Proc["processDelivery()"]
    Proc --> Generic{"provider = generic?"}
    Generic -- はい --> GW["dispatchGenericWebhook()<br/>webhook.received ルールに一致"]
    Generic -- いいえ --> Norm["normalizeEvent()<br/>PR、push、ブランチ作成、<br/>GitHub check_run / commit status、<br/>GitLab pipeline → 正規化イベント"]
    Norm --> Store["storeEvent(): upsertDevLink + applyCheckResult"]
    Store --> Trig["dispatchDevLinkTriggers()<br/>pr.opened · pr.ready · pr.merged · pr.closed<br/>pr.checks_failed<br/>pr.review_requested · pr.changes_requested · pr.approved → runAutomations"]
    Proc --> Log["recordDelivery() (エンドポイントごとに直近 20 件)<br/>エラー時: プロバイダーの再試行が機能するよう receipt を DELETE"]
```

主な不変条件:

- **ワークスペースの特定は一致したシークレットに基づき**、URL パラメータからは行いません。一致が 0 件または曖昧な場合は 401 を返します。
- **冪等性:** `webhook_receipts` の `(endpoint_id, external_id)` は一意です。重複は `deduplicated: true` 付きの 200 を返します。処理に失敗した場合は receipt を削除し、プロバイダーの再試行を飲み込まずに処理できるようにします。
- **チケットキー**はブランチ名（`extractBranchKeys`）とテキスト（`extractTicketKeys`）から抽出します。不明なキーはメモに件数として記録するだけで、配信を失敗させません（2xx を返すことでプロバイダーによる無限の再試行を防ぎます）。
- **レビュー状況**は PR/MR リンクにレビュアーごとに保存し、「修正依頼 > 承認済み > レビュー依頼中」の順で要約します。レビュー系トリガーは要約が変わったときだけ実行します。「承認済み」はレビュアー 1 人の承認を意味し、ブランチ保護の条件を満たしたことは意味しません。古い GitLab は「Request changes」の配信を送らない場合があります。
- **ワークフローのプリセット**は通常のルールです。`prDraft`（`pr.opened`）と `openPullRequests`（すべての `pr.*`）はイベント条件です。「マージ → 完了」は未完了の PR がないことを条件とし、「開かれた」系のプリセットは未着手のチケットだけを移動します。保存済みのルールは変わりません。
- **デプロイ**（`deployment_status`、GitLab のデプロイイベント、または `generic` エンドポイントの `type: "deployment"`。後者は配信 ID が必須）は、コミット SHA（コミットリンク、PR／MR の先頭コミットとマージコミット）、ブランチリンク、指定されたキーでチケットに照合します。リンクはデプロイごと（generic は環境とコミットごと）に更新され、古いタイムスタンプは無視され、自動化は起動しません。`generic` のデプロイは `webhook.received` も起動しません。
- **ボードのカード**は、表示中の全チケットの PR／MR リンクを 1 回のクエリで読み込みます（`listCardGitStatus`）。
- **削除されたブランチ**は既存のリンクを「クローズ」にし、新しいリンクは作りません。
- **開発リンク**（`ticket_dev_links`）は `removed_at` を保持します。誤って紐づいたブランチ／PR のリンク解除には `ticket:edit` が必要で、後続のイベントでリンクが復活したり自動化が実行されたりするのを防ぎます。`upsertDevLink` は `(provider, external_id, ticket_id)` をロックし、実際の変更があった場合のみ `dev_link_added`／`dev_link_updated` アクティビティを発行します。
- **CI 結果**はコミット SHA（PR の場合は `headSha` または名前付きの外部 ID）で照合し、チェック名ごとに保存します。集計の優先順位は `failed > passed > pending` です。`pr.merged` を発火するのは実際にマージを行った配信のみです。

## 送信ウェブフックとチャット通知

```mermaid
sequenceDiagram
    autonumber
    participant Src as "コミット後のトリガー<br/>fireTicketCreated / fireCommentAdded /<br/>fireSprintCompleted / firePagePublished /<br/>自動化アクション"
    participant Emit as lib/webhooks/emit.ts
    participant DB as webhook_deliveries
    participant W as worker.js webhook.deliver
    participant Dest as "宛先 URL<br/>(Slack / Discord / Teams / HTTP)"

    Src->>Emit: emitWebhookEvent(event, data) (呼び出し元へ例外を投げない)
    Emit->>DB: 一致する購読ごとに:<br/>INSERT delivery (pending) + enqueueDelivery<br/>retryLimit 4, retryDelay 30 s, backoff
    W->>DB: pg_advisory_lock('webhook-delivery:' + id)<br/>確定済み行を再読み込みし attempts++ で取得
    W->>W: validateWebhookUrl() DNS チェック済みの固定アドレス<br/>(予約済み/リンクローカル/メタデータを拒否、リダイレクトなし)
    alt チャット宛先
        W->>W: chatBody(): ≤1900 文字,<br/>Slack の山括弧と @everyone/@here をエスケープ
    else 汎用 HTTP
        W->>W: {event, deliveryId, workspaceId, createdAt, data}
    end
    W->>Dest: pinnedPost() 署名 x-agile-signature = sha256=<br/>x-agile-event · x-agile-delivery (10 s, 64 KB 上限)
    alt 2xx
        W->>DB: status = delivered
    else 失敗
        W->>DB: attempts = 5 まで pending → failed
    end
```

シークレットは `webhook_subscriptions` で暗号化されて保存され、ローテーションできます。`webhook_deliveries` はエンドポイントごとに検証済みの直近 20 件の受信配信と、30 日分の送信試行履歴を保持します。`sweep` モードでは、`deliverDueWebhooks()` が `FOR UPDATE SKIP LOCKED` で最も古い pending 行を最大 25 件取得します。

## 自動化ルール

```mermaid
flowchart LR
    Trig["18 種類のトリガー<br/>ticket.created/updated/status/...,<br/>comment.added, page.published,<br/>sprint.completed, due_within_days,<br/>schedule, pr.*, webhook.received"] --> Ctx["rulesForTicket()<br/>ワークスペースまたはプロジェクト単位<br/>+ checkActor()"]
    Ctx --> Cond["matchesConditions()<br/>eq · neq · contains · before · after<br/>{any:[...]} OR グループ"]
    Cond --> Engine["runAutomations()<br/>AsyncLocalStorage による深さガード<br/>(ルールのアクションからルールを再起動しない)"]
    Engine --> Steps["16 種類のアクションを順に実行:<br/>set_status · set_field · assign · add_comment ·<br/>add/remove_label · create_ticket ·<br/>create_from_template · call_webhook ·<br/>notify (アプリ内のみ) · send_chat_message ·<br/>link_ticket · complete_children ·<br/>rollup_estimate · if · for_each"]
    Steps --> Record["recordAutomationRun()<br/>succeeded | failed | partial<br/>ルール名とアクション詳細をスナップショット保存"]
```

- **上限:** `MAX_RULE_ITEMS = 20`、`MAX_BLOCK_DEPTH = 2`、`MAX_FOR_EACH_TICKETS = 100`。`if` は現在のチケットを再読み込みするため、先行するステップの結果が参照できます。`for_each` は事前に予算を確保します（対象は `subtasks`、`parent`、`linked`）。
- **アクターの不変条件:** ルールは作成者／アクターとして `loadCtxForUser(actorId)` で通常のサービスを経由して実行されます。`checkActor()` はアーカイブ済みワークスペースでルールを一時停止し、`disabled_reason = actor_left | actor_deactivated | actor_no_access` としてルールを無効化して、理由を説明する `automation_runs` 行を 1 件記録します。
- **スケジュール:** `automation-due` は `automation_rule_fires`（`ON CONFLICT DO NOTHING`、失敗時は解放）で期限ルールを取得します。`automation-schedule` は処理前に `next_run_at` を取得し、`create_from_template` については最大 10 回分の取りこぼした実行日を再生します。`sprint.cycles` はセッションのアドバイザリロック（`sprint-cycle:<projectId>`）を使ってスプリントを自動でサイクルさせます。
- **通知アクションはアプリ内のみ**で、チケットを閲覧できない受取人は除外されます。

## REST API v1

`/api/v1/workspaces/[ws]/...` は `/api/v1/openapi.json`（Zod スキーマから `z.toJSONSchema` で生成した OpenAPI 3.1）で文書化されています。ルートはプロジェクト、チケットとステータス遷移、スプリントの開始／完了、検索、Wiki の読み取り、トークン管理をカバーします。

```text
apiRoute → requireApi(request)
             ├─ Bearer トークン → SHA-256 → api_tokens (失効していない、期限切れでない)
             ├─ 作成者が有効 + トークンのワークスペースへの現在の所属
             ├─ Ctx をそのワークスペース + apiScopes に限定
             └─ rateLimitGuard("api:" + tokenId, 300 req/min)
         → apiWorkspace(ctx, slug) (他のワークスペースは 404)
         → Zod body / service
         → apiOk / apiError (400 validation · 401 unauthorized ·
                             403 forbidden · 404 not_found ·
                             409 conflict · 429 rate_limited · 500 error)
```

トークンは `agt_` + 256 ビットの乱数で、一度だけ表示され、表示用プレフィックスとともにハッシュのみ保存されます。有効期限は 90 日で、**トークン管理には使用できません**（`assertSessionTokenManagement()` は `ctx.apiTokenId` があるとすべて拒否します）。作成と失効には `workspace:manage` が必要で、監査ログに記録されます。

## 次へ

[13 — 個人データ、フィードバック、システム管理](13-personal-feedback-admin.md) はプライベートデータと運用者向けの平面を扱います。

**リポジトリの接続と状態。** 接続済みリポジトリからの配信は `integration_deliveries.repo_full_name` を記録し、リポジトリごとの状態表示に使います。接続フローのステータス指定はプロジェクトの自動化ルールとして保存します（`lib/integrations/status-rules.ts`）。リポジトリや接続の削除では、このワークスペースの `?source=<endpoint id>` を持つ Webhook だけを削除します。
