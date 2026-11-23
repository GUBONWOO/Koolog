# KOOLOG

日常や勉強の記録を日本語で残したくて自作した個人ブログです。

---

## 技術スタック

| 区分 | 技術 |
|------|------|
| Runtime | Node.js 20 |
| Language | TypeScript |
| Framework | Next.js 16 (App Router) |
| Styling | Tailwind CSS |
| Markdown | react-markdown, remark-gfm |
| Database | PostgreSQL 16 |
| ORM | pg (node-postgres) |
| Infra | Docker, Docker Compose |

---

## 主な機能

- Markdownで記事を作成（GFM対応 — コードブロック・表・リンクなど完全サポート）
- 画像・動画のアップロード（ファイル選択 / URLから取得 / クリップボード貼り付け / ドラッグ＆ドロップ）
- YouTube URLからサムネイルを自動でカバー画像に設定
- カテゴリ別分類（料理・勉強・雑多・秘密フォルダ）
- 秘密フォルダ — PINでログインした場合のみ一覧・詳細を表示（「すべて」や検索結果には表示されない）
- 外部からは閲覧のみ許可 — 投稿・編集・削除は「内部ネットワーク」かつ「PINログイン済み」の場合のみ

---

## フロントエンド構成

```
src/
├── app/
│   ├── layout.tsx               # 共通レイアウト（フォント・Navbar・Footer・サイト共通メタデータ）
│   ├── page.tsx                 # ホーム（HomeContentをSuspenseでラップ）
│   ├── blog/[slug]/
│   │   ├── page.tsx             # 記事詳細（サーバーコンポーネント、DBを直接参照）
│   │   ├── edit/page.tsx        # 記事編集
│   │   └── PostActions.tsx      # 編集・削除ボタン（内部ネットワークからのみ表示）
│   ├── write/page.tsx           # 記事作成
│   └── about/page.tsx           # 自己紹介ページ
└── components/
    ├── HomeContent.tsx          # 記事一覧・カテゴリタブ・検索（クライアントコンポーネント）
    ├── PinGate.tsx              # PINログイン画面（作成・編集ページを保護）
    ├── PostCard.tsx             # 記事一覧カード
    ├── Navbar.tsx               # ナビゲーション
    └── Footer.tsx               # フッター
```

記事詳細ページはサーバーコンポーネントでDBを直接参照し、`generateMetadata`でタイトル・OGタグを動的生成します。APIコールなしでレンダリングされるためSEOに有利で、初期表示も高速です。
ホームページの記事一覧は`HomeContent`（クライアントコンポーネント）が`/api/posts`を呼び出してレンダリングします。
作成・編集ページはクライアントコンポーネントとし、エディターの状態管理やファイルアップロードのUXを処理しています。

---

## バックエンド構成

```
src/
├── proxy.ts                     # IPによるアクセス制御（Next.js 16 Proxy、旧Middleware）
├── app/
│   ├── api/
│   │   ├── posts/
│   │   │   ├── route.ts         # GET 一覧取得（カテゴリ・検索フィルター）、POST 記事作成
│   │   │   └── [slug]/route.ts  # GET 単件取得、PUT 編集、DELETE 削除
│   │   ├── upload/
│   │   │   ├── route.ts         # ファイルアップロード（画像10MB / 動画200MB）
│   │   │   └── from-url/route.ts # URLから画像取得（SSRF対策済み）
│   │   └── auth/route.ts        # GET ログイン状態 / POST PINログイン / DELETE ログアウト
│   └── uploads/[...path]/route.ts # アップロード済みファイル配信
├── lib/
│   ├── db.ts                    # PostgreSQL接続・テーブル初期化
│   ├── posts.ts                 # DB CRUD
│   ├── auth.ts                  # セッションCookie署名・PIN確認・総当たり対策・requireAdmin
│   ├── ip.ts                    # クライアントIP判定・内部/非公開アドレス判定
│   ├── validate.ts              # リクエストボディの検証
│   ├── media.ts                 # magic bytesによるファイル形式判定
│   ├── safeFetch.ts             # 内部アドレスへの接続を拒否するHTTPクライアント
│   └── categories.ts            # カテゴリ定義・日韓マッピング
└── types/post.ts                # Post型定義
```

画像の挿入はファイルアップロード・URL取得・クリップボード貼り付け・ドラッグ＆ドロップの4種類に対応しています。
アップロード・URL取得どちらも、クライアントが送るMIMEタイプやファイル名は信用せず、**ファイルの中身（magic bytes）** で形式を判定して拡張子を決めます。
SVGはスクリプトを含められるため受け付けません。

---

## サーバー・インフラ構成

```
Docker Compose
├── postgres   PostgreSQL 16（データ永続ボリューム）
└── koolog     Node.js 20 + Next.jsビルドイメージ（ポート8082）
               アップロードファイル永続ボリュームマウント
```

---

## アクセス制御・セキュリティ

書き込み系の操作は **2段階** でチェックします。

1. **内部ネットワーク判定**（`proxy.ts` + 各Route Handler）
   外部IPからは書き込みページ・管理APIにアクセスできません。
2. **PINログイン**（`lib/auth.ts`）
   `/api/auth` にPINを送ると、HMAC署名付きの `httpOnly` Cookie（12時間有効）が発行されます。
   書き込みAPIは毎回サーバー側でこのCookieを検証するため、画面を経由せずにAPIを直接呼んでも操作できません。

| エンドポイント | 外部IP | 内部IP（未ログイン） | 内部IP（ログイン済み） |
|------|:-------:|:-------:|:-------:|
| GET /api/posts, /blog/\*（公開記事） | ✅ | ✅ | ✅ |
| 秘密フォルダの一覧・詳細 | ❌ | ❌ | ✅ |
| POST · PUT · DELETE /api/posts | ❌ 403 | ❌ 401 | ✅ |
| /api/upload, /api/upload/from-url | ❌ 403 | ❌ 401 | ✅ |
| /api/auth（PINログイン） | ❌ 403 | ✅ | ✅ |
| /write, /blog/\*/edit | ❌ ホームへリダイレクト | PIN入力画面 | ✅ |

その他の対策:

- **クライアントIPの判定** — `X-Forwarded-For` の**一番右**（直前のプロキシが付けた値）を使用。クライアントが先頭に偽のIPを入れても内部扱いになりません。
- **PIN総当たり対策** — 同一IPで5回、全体で20回失敗すると15分間ロック。比較はタイミング攻撃対策済み。
- **CSRF対策** — Cookieは `SameSite=Lax`、書き込みAPIは `Origin` ヘッダーが自サイトと異なる場合は拒否。
- **SSRF対策**（URLから画像取得）— DNS解決後のIPがプライベート・ループバック・リンクローカル（クラウドのメタデータ）等なら接続しない。リダイレクトのたびに再チェックし、受信しながらサイズ上限を適用。
- **アップロードファイル配信** — 単一ファイル名のみ許可（パストラバーサル対策）、`X-Content-Type-Options: nosniff` と `Content-Security-Policy: sandbox` を付与。
- **大容量アップロード** — Proxyを通るとリクエストボディが10MBまでしかバッファされないため、`/api/upload` はProxyの対象外にし、Route Handler内で同じチェックを行います。

> **nginx（リバースプロキシ）の設定**
> 外部公開はnginx（HTTPS）経由で行っています。クライアントが送ってきた `X-Forwarded-For` は捨て、実際の接続元IPで**上書き**します。
> アップロード上限もアプリ側（動画200MB）に合わせます。
>
> ```nginx
> client_max_body_size 210m;
>
> location / {
>     proxy_pass http://localhost:8082;
>     proxy_set_header Host $host;
>     proxy_set_header X-Real-IP $remote_addr;
>     proxy_set_header X-Forwarded-For $remote_addr;
>     proxy_set_header X-Forwarded-Proto https;
> }
> ```
>
> 内部ネットワークからはポート8082に直接アクセスして投稿します。8082はルーターでポート開放しないでください（直接アクセスではIPヘッダーを偽装され得ます。その場合でもPINログインが必要なので書き込みはできません）。

---

## 環境変数

`.env.example` をコピーして `.env` を作成します。

```bash
cp .env.example .env
```

| 変数 | 説明 |
|------|------|
| `SECRET_PIN` | 管理用パスワード。**未設定の場合はログインできません**（以前の `1234` のようなデフォルト値はありません）。長めの文字列を推奨 |
| `AUTH_SECRET` | セッションCookieの署名キー（`openssl rand -hex 32` などで生成）。未設定の場合は起動ごとにランダム生成され、再起動でログアウトされます |
| `DB_HOST` `DB_PORT` `DB_NAME` `DB_USER` `DB_PASSWORD` | アプリからDBへの接続情報 |
| `POSTGRES_DB` `POSTGRES_USER` `POSTGRES_PASSWORD` | PostgreSQLコンテナの初期化設定 |

---

## 起動

```bash
docker compose up -d --build
```

`http://localhost:8082` でアクセスできます。
