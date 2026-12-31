---
source: architecture/02-identity.md
source_hash: a4285c9eaea93cacea1fe64017a134d7f62e87d0f3026117a3041b28c15e07a5
---

# 02 — 認証とサインイン

Agile には**パスワードも公開サインアップもありません**。アカウントが存在するのは、誰かがワークスペース招待を受け入れたとき、運用者が `cli.js create-workspace` で初期化したとき、または初回の OIDC サインインで所属を持たないユーザーがプロビジョニングされたときだけです。サインインではメールアドレス（または OIDC の身元）の所有を証明し、任意で第 2 要素を確認します。

![メールコードによるサインイン](../../screenshots/02-sign-in.png)

## 認証情報のテーブル

| テーブル（`db/schema/identity.ts`、`workspaces.ts`） | 役割 |
| --- | --- |
| `users` | `citext` のメールアドレス、表示名、`system_role`、`deactivated_at`、`totp_enabled`、`totp_secret_enc`、`oidc_subject`、`last_login_at` |
| `user_settings` | ロケール、テーマ、タイムゾーン、通知／ダイジェストの設定 |
| `sessions` | `token_hash`、`user_agent`、`ip`、`last_seen_at`、`mfa_pending`、`expires_at`、`revoked_at`（有効期間 30 日） |
| `login_codes` | HMAC ハッシュ化した 6 桁コードとマジックリンクトークン。1 回限り・短期有効 |
| `recovery_codes` | HMAC ハッシュ化した 10 文字のバックアップコード。1 回限り |
| `invites` | メールアドレス、ワークスペース、役割、`setup` フラグ、`token_hash`、`expires_at`、`revoked_at`、`accepted_at` |
| `rate_limits` | サインイン、確認、TOTP、再送、セッション、招待の各制限で共有するアトミックな固定ウィンドウカウンター |

## 暗号学的プリミティブ

すべてのヘルパーは `lib/auth/crypto.ts` にあります:

| ヘルパー | 構成 | 用途 |
| --- | --- | --- |
| `newToken()` | 32 バイトの乱数、base64url（256 ビット） | セッション Cookie、招待、マジックリンク |
| `sha256Hex()` | SHA-256 | 高エントロピートークン（セッション、招待、API トークン）の保存 |
| `codeHash(email, code)` | `HMAC-SHA256(AUTH_SECRET, "email:code")` | 6 桁コードを送信先メールアドレスに紐づける |
| `recoveryHash(userId, code)` | `HMAC-SHA256(AUTH_SECRET, "recovery:userId:code")` | リカバリーコードをアカウントに紐づける |
| `safeEqualHex()` | `crypto.timingSafeEqual` | 定数時間でのハッシュ比較 |
| `encryptSecret()` / `decryptSecret()` | `TOTP_ENC_KEY` を鍵とする AES-256-GCM | TOTP シークレット（および `AI_ENC_KEY` を使うプロバイダーキー） |

生の値は一切保存されません。Cookie にはランダムなトークン、データベースにはその SHA-256 ハッシュのみ、コードには HMAC のみを保存します。

## 招待とアカウント作成

```mermaid
sequenceDiagram
    autonumber
    actor O as ワークスペースオーナー / CLI
    participant I as lib/auth/invites.ts
    participant M as lib/auth/mail.ts
    actor N as 招待される人
    participant A as app/api/auth/invite/*
    participant S as lib/auth/session.ts

    O->>I: invite(email, workspaceId, role)
    I->>I: newToken() → invites.token_hash = sha256(token)
    I->>M: 招待リンク /invite/:rawToken をメールで送信
    M-->>N: メール（raw トークンはアクションの戻り値に含まれません）
    N->>A: GET /invite/:token
    A->>I: getPendingInvite(token)<br/>ハッシュで検索、未使用、有効期限内、未失効
    I-->>A: inviteStep() = join | confirm | signIn
    alt 新しいメールアドレス、または未着手の setup オーナーアカウント
        A-->>N: 表示名を選択
        N->>A: 招待を受け入れる
        A->>A: トランザクション: ユーザー + membership<br/>+ user_settings を作成、招待を受諾済みにする
        A->>S: newSessionValues() がセッションをアトミックに作成
        S-->>N: __Host-session Cookie
    else 同じメールアドレスでサインイン済みの既存アカウント
        A-->>N: 所属の追加を確認
    else 既存アカウントで未サインイン
        A-->>N: 先にサインインし、/account/workspaces から受け入れる
    end
```

`inviteStep()`（`lib/auth/invites.ts`）は、招待がアカウント乗っ取りの経路にならないようにするガードです:

- **そのメールアドレスのアカウントがない** → `join`（アカウントと所属を作成）。
- **同じメールアドレスでサインイン済みのアカウントがある** → `confirm`（所属の追加のみ）。
- **アカウントはあるが未サインイン** → `signIn`。ただし、`setup` オーナー招待によって事前に作成され、まだ手が付けられていないアカウントは例外です。ログインも 2FA も OIDC の subject もなく、オーナー所属が 1 件のみで過去のセッションがない場合、`join` によってそのオーナーがアカウントを確保できます。

メンバーを削除すると、`memberships_revoke_access` および管理／招待サービスによって付与、セッション、API トークンが失効します。システム管理者をワークスペースへ招待することはできません（[03 — 認可](03-authorization.md) を参照）。

## パスワードレスサインインの状態遷移図

```mermaid
stateDiagram-v2
    [*] --> SignedOut
    SignedOut --> CodeRequested: POST /api/auth/login-code<br/>メールアドレス + レート制限
    CodeRequested --> CodeVerified: POST /api/auth/verify-code<br/>codeHash(email, code)、1 回限り
    SignedOut --> MagicLinkSent: メール /auth/magic/:token
    MagicLinkSent --> CodeVerified: GET /auth/magic/:token<br/>1 回限りの使用確認
    CodeVerified --> MfaPending: users.totp_enabled = true<br/>session.mfa_pending = true
    CodeVerified --> Authenticated: users.totp_enabled = false<br/>__Host-session HttpOnly; Secure; SameSite=Lax
    MfaPending --> Authenticated: POST /api/auth/2fa<br/>TOTP または 1 回限りのリカバリーコード
    MfaPending --> SignedOut: セッションの失効 / 期限切れ
    Authenticated --> SignedOut: POST /api/auth/logout<br/>または失効 / 無効化
    Authenticated --> MfaPending: /account/security で TOTP を登録
```

**メールコードのフロー。** `/login` からメールアドレスを送信すると、`POST /api/auth/login-code` がメールアドレス単位・IP 単位・全体のレート制限（`lib/auth/rate-limit.ts`）を確認し、6 桁のコードを生成して `codeHash(email, code)` を短期間保存し、メールで送ります。`POST /api/auth/verify-code` で再度制限を確認し、HMAC を定数時間で比較してコードをアトミックに使用済みへ標識し、セッションを発行します。

**マジックリンク。** `/auth/magic/[token]` は HMAC 保存されたトークンを 1 回だけ検証して消費し、同じセッションを作成します。期限切れまたは使用済みのリンクは `/auth/magic/expired` に着地します。

**レート制限。** `checkRateLimit()`（`lib/auth/rate-limit.ts`）は `rate_limits` に対する単一のアトミックな固定ウィンドウ upsert です。衝突時にはウィンドウが経過していれば `count` と `windowStart` を同時にリセットするため、並行リクエストでウィンドウが延長されることはありません。`checkIpRateLimit()` は不明な IP（`0.0.0.0`）をスキップするため、設定ミスのプロキシ 1 台でインストール全体がロックアウトされることはありません。メールアドレス単位・トークン単位の制限は引き続き適用されます。状態を変更する認証ルートはすべて `originGuard` を呼びます（Origin のホストとプロトコルが `APP_URL` と一致する必要があります）。

| ガード | 制限 | ウィンドウ |
| --- | --- | --- |
| `login:email:<email>` / `login:ip` | 5 / 20 | 1 時間 |
| `code:resend` の IP／メールアドレスクールダウン | 10 / 無音 60 秒 | 1 時間 |
| `verify:ip`, `2fa:ip` | 10 / 30 | 15 分 |
| `totp:<userId>`, `2fa:recovery:<userId>`, `totp:day:<userId>` | 5 / 10 / 30 | 5 分 / 15 分 / 24 時間 |
| `invite-accept` の IP ＋ トークンハッシュ単位 | それぞれ 10 | 15 分 |
| ワークスペースごと・UTC 日ごとに 20 件の招待 | アドバイザリーロック付きカウンター | 1 日 |
| `oidc:login` / `oidc:callback` | 20 / 10 | 15 分 |
| `api:<tokenId>` | 300 | 1 分 |

## 任意の TOTP 二要素認証とリカバリーコード

```mermaid
flowchart LR
    Enroll["/account/security<br/>TOTP シークレットを生成"] --> Enc["encryptSecret(secret)<br/>TOTP_ENC_KEY による AES-256-GCM"]
    Enc --> Store["users.totp_secret_enc<br/>users.totp_enabled = true"]
    Store --> Pending["次回サインイン時:<br/>sessions.mfa_pending = true"]
    Pending --> Gate["getSession() は保留中セッションを返す;<br/>到達できるのは /api/auth/2fa と /api/auth/recovery-code のみ"]
    Gate --> TOTP["lib/auth/totp.ts<br/>TOTP コードの検証"]
    Gate --> Rec["recovery_codes<br/>recoveryHash(userId, code)<br/>1 回限りコードの消費"]
    TOTP --> Clear["mfa_pending を解除"]
    Rec --> Clear
    Clear --> Full["完全なセッション（すべてのルートへアクセス可）"]
```

- 登録時には、2FA のエンドポイントのみに制限された**保留中**のセッションが作られます。すべてのアプリルートに対して `getVerifiedSession()` は `mfa_pending` セッションを未サインインとして扱います。
- TOTP は 30 秒ステップで ±1 のウィンドウを使い、単調増加する `users.totp_last_used_step` による**リプレイ防止**を備えます。レート制限のキーはセッションではなく**アカウント**です。2FA の有効化・無効化は他のすべてのセッションを失効させ、現在のセッション Cookie をローテーションします。`completeMfa()` はトークンをローテーションする**前に** `mfa_pending` を解除します。ローテーションだけでは保留フラグが新しいセッションへコピーされ、解除だけではコピー済みの 2FA 前 Cookie が有効なまま残るためです。
- TOTP シークレットは `TOTP_ENC_KEY` で暗号化されます。リカバリーコードは 10 文字の 1 回限り HMAC ハッシュで、新しいセットを生成すると古いセットは置き換えられます。
- 2FA は**システム管理者にとって任意**で、`cli.js setup-admin-2fa` により事前登録できます。

## 任意の OIDC SSO

`OIDC_ISSUER_URL`、`OIDC_CLIENT_ID`、`OIDC_CLIENT_SECRET` の 3 つがすべて設定されると、`app/api/auth/oidc/*` と `lib/auth/oidc.ts` が認証コードフローを実行します:

1. ランダムな `state`（PKCE 風の nonce）を短期間の Cookie に保存してプロバイダーへリダイレクトし、戻ってきた `state` を検証します。
2. 有界な `fetch`（`AbortSignal.timeout`）でコードをトークンと交換します。`OidcError`、`state` エラー、レート制限エラーはすべて `/login?error=oidc_failed` へ汎用的にリダイレクトし、プロバイダーの詳細が漏れないようにします。
3. プロバイダーの **JWKS** に対して ID トークンの署名を検証し、issuer、audience、有効期限も確認します。
4. `users.oidc_subject` と照合するか、**所属を持たない**新規アカウントをプロビジョニングします。SSO だけではワークスペースや管理権限は付与されず、招待（または所属）と CLI による昇格が引き続き必要です。

## セッション、無効化、ログアウト

`lib/auth/session.ts` は `getSession()` をリクエストごとに React `cache()` でメモ化します。`loadSessionByToken()` は **`sessions` を `users` に結合**して `users.deactivated_at IS NULL` で絞り込むため、無効化と競合したサインインも無効になります。`last_seen_at` は 5 分に 1 回までにスロットリングされます。`/account/security` はデバイス情報（ユーザーエージェント、IP）付きでセッションを一覧表示し、個別またはすべての失効を行えます。

**削除ではなく無効化:** システム管理者は `/admin/users` でユーザーを無効化します。無効化によりすべてのセッションと API トークンが即座に失効し、すべての経路（Web、API トークン、自動化のアクター、フィード、連携）で `Ctx` が空になり、`admin_audit` に監査記録が残ります。最後の有効なシステム管理者の無効化と、自分自身の無効化は拒否されます。

![アカウントのセキュリティ設定：二要素認証、セッション、設定](../../screenshots/11-account.png)

## 次に読む場所

[03 — 認可とテナンシー](03-authorization.md) では、認証済みユーザーがどのように `Ctx` へ変換され、何ができるかを説明します。
