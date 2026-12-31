---
source: architecture/08-attachments-and-media.md
source_hash: 17850fab6303948c20d8cc4fed3c81572ecce220371d89a336b6deaf34628b43
---

# 08 — 添付ファイルとメディア

アップロードは **ブラウザから非公開の S3 互換ストレージ（RustFS）へ直接** 行われます。短期間の署名付き URL を使い、Next.js サーバーはファイルのバイト列を中継しません。サーバーは各段階をゲートします。署名発行前に権限とクォータを確認し、確認（confirm）時にコンテンツ検査、ウイルススキャン、画像処理、クォータの再確認を行います。

```mermaid
sequenceDiagram
    autonumber
    actor B as ブラウザ (upload-client.ts)
    participant A as app/actions/attachments.ts
    participant U as lib/attachments/upload.ts
    participant DB as PostgreSQL
    participant S3 as RustFS (files ドメイン)
    participant Clam as ClamAV

    B->>A: requestUploadAction(parentId, context, filename, size, mime)
    A->>U: requestUpload(ctx, input)
    U->>U: resolveUploadTarget() + assertCan<br/>(attachment:upload / page:edit / 会議の編集)
    U->>U: validateUpload(): ブロック拡張子、MIME ごとの上限、<br/>assertQuotaFits()（ファイル 25 MB、既定クォータ 5 GiB）
    U->>DB: tx + pg_advisory_xact_lock(hashtext(workspaceId))<br/>attachments 行を INSERT（status = pending）
    U->>S3: presignPut(key, ContentType, ContentLength, TTL 600 s)
    U-->>B: アップロード URL + attachment id
    B->>S3: XMLHttpRequest PUT バイト列（進捗 / 中止）
    alt アップロード失敗またはキャンセル
        B->>A: cancelUploadAction()
        A->>S3: deleteObject()
        A->>DB: pending 行を削除
    else アップロード成功
        B->>A: confirmUploadAction(id)
        A->>U: confirmUpload(ctx, id)
        U->>S3: headObject() + fetchPrefix(4096 B)
        U->>U: fileTypeFromBuffer() によるマジックバイト判定<br/>pe/elf/macho/dmg または推定 MIME の上限超えなら削除
        U->>Clam: scanStream() zINSTREAM（有効な場合）
        Note over U,Clam: 感染時 → オブジェクトと行を削除<br/>スキャナーエラー → 既定で fail-closed
        opt 画像ポリシー runAt = server かつ image/*
            U->>U: processImage()（PNG/JPEG/WebP、sharp）<br/>その場で上書き、または派生キー + WebP サムネイル
        end
        U->>DB: advisory lock → 最終 assertQuotaFits(finalSize, declaredSize)
        U->>DB: status = ready、ticket_events.attachment_added を INSERT
        opt 動画コンテキスト かつ JOB_DISPATCH=boss
            U->>U: enqueueVideoJob()（pg-boss video.process）
        end
        U-->>B: ready の添付ファイルビュー
    end
```

## 検証レイヤー

| レイヤー | 検査内容 | ソース |
| --- | --- | --- |
| 署名発行前（Pre-presign） | 親が 1 つだけ（`ticketId \| commentId \| pageId \| meetingId`）、`resolveUploadTarget` による権限、コンテキストの解決、`BLOCKED_EXTENSIONS`、MIME ごとの最大バイト数（`MAX_ATTACHMENT_BYTES` 25 MB、`ABSOLUTE_MAX_FILE_SIZE_BYTES` 1 GiB）、ファイル数とワークスペースのストレージクォータ | `lib/attachments/shared.ts`、`limits.ts`、`lib/images/context.ts` |
| 同時実行 | `pg_advisory_xact_lock(hashtext(workspaceId))` がクォータ検査と行作成を包み、並列アップロードでクォータを超えないようにする | `lib/attachments/upload.ts` |
| 確認時（Confirmation） | オブジェクトが存在すること（`headObject`）、`fileTypeFromBuffer` によるマジックバイト判定、**推定された** MIME に対する最大バイト数の再検査（宣言上 1 B のアップロードで 25 MB を持ち込めないようにする）、ClamAV `zINSTREAM` スキャン | `lib/attachments/virus-scan.ts` |
| スキャン後 | コンテキストごとの画像ポリシー（`instanceSettings.image_processing`）、ベストエフォートの WebP サムネイル（`<key>.thumb.webp`）、実サイズによる最終クォータ再検査、`status = ready` | `lib/images/policy.ts`、`lib/attachments/thumbnail.ts` |

`attachments` は CHECK 制約で **単一の親** を強制し、さらに `${workspaceId}/${segment}/${uuid}-${sanitizeName(filename)}` の形式で一意な `storage_key` を持ちます。ウイルススキャンはシステム管理者が `/admin/settings/virus-scan` で（`enabled`、`failClosed`、`timeoutMs`）設定し、環境変数 `VIRUS_SCAN_ENABLED/HOST/PORT` と組み合わせます。既定では **fail-closed（失敗時はブロック）** です。

## ダウンロード時の権限確認

```mermaid
flowchart LR
    Doc["保存済みリッチテキストまたは UI リンク<br/>/api/attachments/:id/download"] --> Route["app/api/attachments/[id]/download/route.ts"]
    Route --> ACL["lib/attachments/download.ts<br/>親の ACL が単なる所属より優先:<br/>page:view · meeting:view ·<br/>親チケットのプロジェクトに対する attachment:download"]
    ACL --> Thumb{"?thumb=1 で<br/>サムネイルあり?"}
    Thumb -- はい --> Key[".thumb.webp キー"]
    Thumb -- いいえ --> Orig["元の storageKey"]
    Key --> Presign["presignGet(key, TTL 300 s,<br/>?download=1 なら inline | attachment)"]
    Orig --> Presign
    Presign --> Resp["署名付き URL への 302 リダイレクト"]
```

説明文の画像は常に `/api/attachments/<id>/download` を参照し、**署名付き URL や外部ホストは決して使いません**。そのため署名付き URL の有効期限が切れても保存済みドキュメントは有効なままですし、ダウンロード時には必ず現在の権限を再確認します。`?download=1` は `Content-Disposition: attachment` を強制し、`?thumb=1` は利用可能な場合に WebP サムネイルを返します。削除時はまず、その添付ファイルがチケットの説明文またはページの現行版から参照されていないかを確認してから、行を論理削除し、オブジェクトとサムネイルを削除します。

## 動画の圧縮とクリーンアップ

`JOB_DISPATCH=boss` のとき、有効なコンテキスト内の動画は `processingStatus = 'queued'` となり、`video.process` がキューに登録されます（シングルトンキー、`retryLimit: 2`、有効期限 30 分）。`lib/videos/job.ts` が `queued|processing` を取得し、一時ディレクトリへストリームし、`ffmpeg-static` で H.264/AAC の MP4 に変換します（`-map_metadata -1`、解像度とバイト数の上限、`keepIfSmaller`、並列数 ≤ 4）。その後、advisory lock の下で保存済みオブジェクトを差し替えます。失敗時は再試行のうえ `failed` を記録し、**元のファイルは常に保持されます**。

`runOrphanAttachmentCleanup()`（`worker.js` にも同じ処理があります）は、1 時間以上経過した古い `pending` 行と、1 日以上経過した論理削除済み行を、対応する S3 オブジェクトとともに削除します。

## アイコン、アバター、フィードバック写真

- **プロフィールアバターとプロジェクトアイコン** は `icon_key` / `avatar_key` の規約を使います。組み込みプリセット、または検証済みの PNG/JPG/WebP アップロード（SVG アップロードは不可）で、認証済みかつワークスペース単位でスコープされたルートから `ETag` と短期キャッシュで配信されます。
- **フィードバック写真** は `attachments` がワークスペースを必要とするため `feedback_photos` に保存されます。専用の 2 段階フロー、MIME スニッフィングの許可リスト、ClamAV `scanBuffer`、メタデータ除去、ユーザーごと 100 MB のクォータ、`feedback` 画像ポリシー（既定でサーバー側 WebP 変換を有効）を使います。[13 — 個人設定、フィードバック、システム管理](13-personal-feedback-admin.md) を参照してください。

## 次へ

[09 — 検索、ナビゲーション、UI](09-search-navigation-ui.md) では、ユーザーがコンテンツを探し、アプリ内を移動する方法を説明します。
