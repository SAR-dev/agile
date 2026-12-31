---
source: architecture/11-ai-and-chat.md
source_hash: 417535648ee0bfeaa63f135ff16d1c9540fe6cf7ff7e3a8b7f7e0e15454e9d0e
---

# 11 — AI とワークスペースチャット

Agile は **ユーザー自身の OpenAI 互換プロバイダー** を持ち込みます。各ワークスペースで 1 つの base URL、モデル、API キーを設定し、`AI_ENC_KEY` で暗号化して UI では書き込み専用に扱います。アプリに同梱のプロバイダーキーはありません。AI の下書きはユーザーが手動で挿入するプレビューであり、自動保存はされません。ワークスペースチャットはプロジェクト／チケット／Wiki のコンテキスト、`@` 参照、アップロードファイル、アプリ自身のドキュメントについて回答し、**作成者に限られた非公開** のものです。

![非公開の履歴の横に表示されるワークスペースの AI チャット](../../screenshots/19-workspace-chat.png)

## プロバイダーの設定

```mermaid
flowchart LR
    Owner["ワークスペースオーナー<br/>(workspace:manage)"] --> Settings["/w/[ws]/settings/ai<br/>app/actions/ai.ts"]
    Settings --> Rate["rateLimitGuard('ai:save', 30/h)"]
    Rate --> Enc["encryptAiKey()<br/>AI_ENC_KEY による AES-256-GCM"]
    Enc --> DB[("workspace_ai_settings<br/>base_url · model · api_key_enc<br/>enabled · supports_images · allow_pdf_uploads")]
    DB --> Read["getSettings(): 公開ビュー<br/>hasApiKey の真偽値のみ"]
    DB --> Internal["getInternalSettings(): 復号する<br/>リクエスト実行時のみ"]
    Internal --> Client["lib/ai/client.ts<br/>validateAiBaseUrl() + DNS 固定 IP<br/>応答上限 1 MB / 20k 文字"]
```

`lib/ai/url-policy.ts` がアドレスを分類し、安全でない宛先を拒否します。非ストリーミング呼び出しでは DNS 検証済み IP に固定してリバインディングを防ぎ、エラーはリクエスト本文やキーをログに残さず、ローカライズされた `errors.ai.*` キーへ変換します。レート制限はユーザーごと 20 リクエスト / 5 分、ワークスペースごと 100 リクエスト / 時間、接続テストは 10 リクエスト / 10 分です。

## 下書き作成と要約

`assistTicketDescriptionAction` は `ai:use` を確認し、チケットを読み込んで `ticket:edit` を要求します。`assistPageSummaryAction` は `page.canEdit` を要求します。`lib/ai/service.ts` は `lib/ai/tasks.ts` のプロンプトで `chatCompletion` を呼びます（`DRAFT_MAX_TOKENS` は英語 700 / 日本語 1200）。プロンプトにはチケットキー、タイプ、ステータス、タイトル、現在の説明文、指示を含め、リンク・人名・日付・受け入れ基準をでっち上げることを禁じ、閲覧者のロケールに従います（日本語では丁寧なです・ます調）。結果は **手動で挿入するため** に返されます。

## チャットリクエストのライフサイクル

チャットは `/w/[ws]/chat`（履歴の横に全画面の会話）と、プロジェクト画面のスライドオーバーパネルにあります。チャットはプロジェクト、プロジェクトなし、チケット、または公開済み Wiki ページに紐づけられます。

```mermaid
sequenceDiagram
    autonumber
    actor U as 作成者
    participant R as POST /api/projects/chat
    participant H as lib/ai/chat-history.ts
    participant X as lib/ai/* コンテキストビルダー
    participant P as プロバイダー (streamText)
    participant DB as PostgreSQL

    U->>R: 最新の質問のみ（≤4000 文字）+ chatId + references + fileIds
    R->>R: originGuard · getCtx · assertCan("ai:use")<br/>プロジェクトのアクセス確認（制限時は 404）<br/>rateLimitGuard(ユーザー + ワークスペース)
    R->>H: saveQuestion() トランザクション
    H->>DB: 最初の質問で chat を作成（ON CONFLICT DO NOTHING）<br/>SELECT chat FOR UPDATE · clientMessageId の重複排除<br/>ready ファイルを関連付け · 固定なし 50 件超を整理
    H-->>R: 直近 10 件のメッセージ · replySeq · questionIds
    R->>X: 参照の解決（@、KEY-N、/wiki/SPACE/uuid）<br/>各参照の権限を再確認 · loadReferenceContext
    R->>X: loadFileContext + loadChatImages
    R->>X: selectAppDocs(questions, locale)
    opt チャットに対象（チケットまたはページ）がある
        R->>X: buildSubjectContext(残り予算)
    end
    opt 対象なし
        R->>X: buildProjectContext(残り予算)
    end
    R->>P: streamText(システムプロンプト + 最後のユーザーメッセージにフェンス囲みのデータ)
    P-->>U: UI メッセージストリーム（テキスト差分、15 s ごとの : ping、<br/>メタデータ: omitted, references, shortened, contextShortened...）
    R->>H: finally: 中止／エラー時でも saveReply()<br/>（空の回答は無視）
    H->>DB: ai_chat_messages（seq: 奇数 = ユーザー、偶数 = アシスタント）
```

クライアントから信頼するのは最新の質問のみです。過去のやり取りはデータベースから読み込むため、呼び出し側が `system` メッセージを偽装できません。再試行は `client_message_id` で重複排除します（同じテキストなら上書きされるまで古い回答を保持し、編集されたテキストなら質問を書き換えて以降のメッセージを削除します）。

## コンテキストの組み立てと 16,000 文字の予算

すべてのコンテキスト片は質問ごとに **閲覧者の現在のアクセス権を確認** してから、明示的な省略マーカー付きで上限付きの予算に収められます。

```text
CONTEXT_CAP = 16,000 文字
┌──────────────────────────────────────────────────────────────────┐
│ <app_docs> ≤ 4,000（ユーザーガイド＋動作リファレンスの節）       │
├──────────────────────────────────────────────────────────────────┤
│ @ 参照 合計 ≤ 10,000（1 参照 ≤ 6,000、最大 5 件まで選択）        │
├──────────────────────────────────────────────────────────────────┤
│ 対象コンテキスト（チケット/ページ）／プロジェクトコンテキスト    │
│   （残りを優先順に、行単位で収まる分だけ割り当てる）             │
└──────────────────────────────────────────────────────────────────┘
```

| ビルダー | 収集する内容 | 上限 |
| --- | --- | --- |
| `buildSubjectContext` → `buildTicketContext` (`ticket-context.ts`) | 説明文、固定コメント＋最新の未解決コメント、親／子／リンク先チケット（1 ホップ）、読み取り可能なバックリンク／リンク先 Wiki ページ | 説明文 ≤ 6000、コメント ≤ 30 件（各 ≤ 600 文字）、関連チケット ≤ 30 件、Wiki ページ ≤ 10 件（各 ≤ 1200 文字） |
| `buildSubjectContext` → `buildPageContext` (`page-context.ts`) | 公開済みページ本文、未解決コメント、子／リンク先ページ、言及されているチケット | 本文 ≤ 10000、コメント ≤ 30 件、子ページ ≤ 10 件＋リンク先ページ ≤ 10 件、言及チケット ≤ 30 件 |
| `buildProjectContext` (`project-context.ts`) | アクティブスプリント、未完了チケット、スプリント内完了チケット、直近の閲覧可能な Wiki ページ 5 件、コメント付きで最大 3 件の言及チケット | 未完了 ≤ 200 件＋完了 ≤ 200 件；優先順に行単位で予算を割り当て；`omitted` 件数を報告して担当者別の数字を正確に保つ |
| `loadReferenceContext` (`chat-references.ts`) | `@` 参照に加え、質問内で検出された `KEY-N` および `/wiki/SPACE/<uuid>` リンク | `REFERENCES_CAP = 10,000`、`REFERENCE_CAP = 6,000`、均等配分（本文が短いものから優先） |
| `selectAppDocs` (`app-docs.ts`) | `docs/user-guide.md`（または `docs/ja/user-guide.md`）と `docs/behavior-reference.md` の節。重み付きキーワードと日本語用語の拡張で照合 | `APP_DOCS_CAP = 4,000`、≤ 4 節；各節に `APP_URL` から組み立てた絶対リンクを付与 |

データは **最後のユーザーメッセージ** の `<project_data>` および `<app_docs>` のフェンス内に配置され、ブロック内の `<` を含むタグ名はエスケープされるため、取得したテキストでフェンスを破ったり命令を偽装したりできません。システムプロンプトには質問者のワークスペースとプロジェクトにおける役割を記載し、プロジェクトの事実は `<project_data>` に、アプリの案内は `<app_docs>` に限定します（該当する正確なリンクを付け、該当がなければ「ドキュメントに記載がありません」と答えます）。また、チケットキー・人名・日付の捏造を禁じます。

## チャットファイル、画像、アプリヘルプ

- **チャットファイル**（`ai_chat_files`）は非公開で、`pg_advisory_xact_lock(hashtext(workspaceId))` の下でクォータに算入されます。600 秒の署名付き PUT を要求 → 確認（サイズ、任意の ClamAV fail-closed スキャン、厳格な UTF-8 テキスト抽出または `extractPdfText`、あるいは画像を新しいキーへ再エンコード）。テキストファイルは常に許可されます。PDF（≤ 10 MB、50 ページ）と画像（≤ 5 MB、最長辺 1568）は、ワークスペースオーナーがそれぞれのスイッチを有効にした場合のみ利用できます。上限は 1 質問あたり 3 ファイル、1 チャットあたり 10 ファイル、抽出テキスト 20,000 文字、1 リクエストあたり画像 ≤ 3 枚です。画像はストレージ URL ではなくバイト列としてモデルへ送ります。
- **参照されている添付ファイル:** 参照先チケット／ページの `ready` な添付ファイルは最大 10 件まで、ストリーム開始時にダウンロード可能なメタデータ（`referenceFiles`）として一覧表示されます。
- **アプリヘルプ:** すべてのチャット（プロジェクト、プロジェクトなし、チケット、ページ）が `lib/ai/app-docs.ts` を使い、「～のやり方」「なぜ拒否されたのか」といった質問に答えられます。`next.config.ts` は 3 つのドキュメントファイルを standalone ビルドに含めます。

## プライバシーと保持

| ルール | 適用方法 |
| --- | --- |
| 質問と回答は作成者専用 | `ai_chats.user_id`；`subjectVisible` SQL が、対象が削除されたか閲覧できなくなったチャットを隠す |
| ユーザー・ワークスペース・プロジェクトごとの固定なしチャット 50 件 | `chat-history.ts` が新しい質問時に `updatedAt` 順で整理；固定済みチャットは最大 10 件まで年数・件数の制限から除外 |
| 最終メッセージから 90 日後の保持期限 | `cleanup.expired` が `updated_at < now() - 90 days AND pinned_at IS NULL` の `ai_chats` を削除；名前変更／固定／移動は意図的に `updatedAt` を更新**しない** |
| 所属の終了 | 所属の削除処理がワークスペースとそのチャットへのアクセスを失効させる |
| 古いチャットファイル | `sweepChatFiles` が 24 時間超（未 `ready` の場合は 1 時間超）で `message_id IS NULL` の `ai_chat_files` を、S3 オブジェクトを先に削除してから削除 |
| モック AI プロバイダー | `/api/mock/ai/v1/chat/completions` がデモやスクリーンショット向けに決定的なストリーム応答を返す |

## 次へ

[12 — 連携、Webhook、自動化](12-integrations-and-automations.md) では、外部イベントとルールの実行を説明します。
