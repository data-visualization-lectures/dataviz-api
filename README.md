# dataviz-api (Supabase × Stripe × Vercel)

Supabase 認証と Stripe サブスクリプションを扱う Vercel サーバレスAPIです。フロントエンドは `https://app.dataviz.jp` を想定しています。

## 特例組織

### 大学

Supabase の `academia_domains` テーブルで管理されている大学ドメインのユーザーには、`isAcademiaEmail` 判定によって自動的にサブスクリプションが付与される仕組み（api/me.ts）が存在します。

ドメインの追加・削除・無効化は Supabase Dashboard から `academia_domains` テーブルを操作して行います。`is_active` を `false` にするとドメインが無効化されます。変更は最大5分で反映されます（インメモリキャッシュのTTL）。



## 環境変数

必須（`api/_lib/config.ts` で検証）:
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (サービスロールで subscriptions/profiles を読み書き)
- `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (Stripe Webhook 検証とAPI呼び出し)

任意:
- `FRONTEND_BASE_URL` (省略時 `https://app.dataviz.jp`)
- `PUBLIC_PROJECT_USER_ID` (パブリックプロジェクトの所有ユーザーID)
- `SUBSCRIPTION_SCOPE_ENFORCEMENT` (Phase 3B の書き込み系 scope enforcement。production は有効化作業まで `false`)
- `CRON_SECRET` (production では必須。Vercel Cron がこの値を `Authorization: Bearer` で送り、`api/cron-expire-subscriptions.ts` が照合する。未設定だと Cron エンドポイントは 401 を返す。`NODE_ENV=development` のときだけ未設定でも通る)

Checkout の価格は環境変数ではなく `plans` テーブルの `stripe_price_id` を `api/_lib/plans.ts` / `api/_lib/plan-catalog.ts` で解決する。

Phase 6 前の `team_member` scope 継承、Phase 3B flag 有効化、旧契約表示方針は [docs/pre-phase6-access-policy.md](docs/pre-phase6-access-policy.md) を参照。

## Supabase スキーマ
- `profiles(id, display_name, created_at, updated_at)`
- `plans(id, stripe_price_id, canonical_plan_id, name, description, amount, currency, scope)`
- `subscription_status` enum: `none | active | past_due | canceled | incomplete | trialing`
- `subscriptions(id, user_id UNIQUE, stripe_customer_id, stripe_subscription_id, plan_id, status, current_period_end, created_at, updated_at)`
- `academia_domains(id, domain UNIQUE, university_name, is_active, created_at, updated_at)`

### 型定義（`api/_lib/database.types.ts`）

`api/_lib/database.types.ts` は Supabase CLI が本番スキーマ（`public`）から生成したファイルで、`supabaseAdmin` の型に使っています。手で編集しないでください。テーブル・列・関数を変える migration を本番に適用したら、次のコマンドで再生成してコミットします。読み取るのはスキーマの定義だけで、データは読みません。

```bash
npm run gen:types
```

Cartogram / Choropleth のbuilder単位 `app_name` へのデータ移行手順は [docs/geo-map-project-app-name-migration.md](docs/geo-map-project-app-name-migration.md) を参照。

## エンドポイント
- `GET /api/me`  
  - 認証: `Authorization: Bearer <access_token>` (Supabaseセッション)  
  - 戻り値: `{ user, profile, subscription }`。未認証は401。CORSは `https://app.dataviz.jp` のみ。

- `POST /api/billing-create-checkout-session`  
  - 認証必須。`subscriptions` から `stripe_customer_id` を取得/なければ作成して保存。  
  - リクエストは従来どおり `{ plan, currency }` を受け付け、内部で legacy alias を実際の `plans.id` に解決する。  
  - `subscriptions.status === "active"` の場合は `200 { error: "already_subscribed", redirect_url: <FRONTEND_BASE_URL>/account }` を返し、Checkoutを作らない。  
  - それ以外はサブスク用 Checkout セッションを作成し `{ url }` を返す。

- `POST /api/billing-create-portal-session`  
  - 認証必須。`stripe_customer_id` がない場合は400 `no_stripe_customer`。  
  - Stripe Billing Portal セッションを作成し `{ url }` を返す。

- `POST /api/stripe-webhook`  
  - Stripe Webhook 受信用。raw body で署名検証。
  - イベントに応じて `subscriptions` を upsert:
    - `checkout.session.completed`: Stripe Subscription を取得し、`status`/`current_period_end`/`stripe_subscription_id`/`stripe_customer_id`/`plan_id` を保存。
    - `customer.subscription.updated`: status を `active/trialing/past_due/canceled/incomplete` にマップし更新。plan_id, period_end も更新。
    - `customer.subscription.deleted`: status を `canceled` にし、subscription_id と period_end は保持。
    - `invoice.payment_succeeded`: status を実際の Subscription 状態（なければ active）に更新し、period_end, plan_id を更新。
    - `invoice.payment_failed`: status を `past_due` に更新し、period_end, plan_id を更新。
  - user_id は `subscription.metadata.user_id` か Stripe Customer の `metadata.user_id` から取得する。取得できない場合は警告ログのみ。

- `GET /api/cron-expire-subscriptions`  
  - Vercel Scheduled Functions 用。  
  - `current_period_end` が過ぎていて `cancel_at_period_end=true` のものは `canceled` へ更新。  
  - `trialing` で期限切れのものも `canceled` へ更新。  

## ステータス扱いの補足
- Stripeステータス → Supabase `subscription_status`:
  - active → active
  - trialing → trialing
  - past_due/unpaid → past_due
  - incomplete → incomplete
  - incomplete_expired/canceled → canceled
  - 未判定 → none
- `subscription_id` と `current_period_end` は解約後も保持。
- `plan_id` は Stripe Price ID と `plans.stripe_price_id` の一致で解決し、未解決なら Webhook を失敗させて再試行する。
- `plans.canonical_plan_id` は USD/JPY や旧 plan alias を同じ契約ファミリーへ束ねるための内部列。phase 2 では `subscriptions.plan_id` 自体は既存値を維持する。

## 動作確認のヒント
- Stripe CLI: `stripe listen --forward-to <vercel-endpoint>/api/stripe-webhook`  
  - 例: `stripe trigger checkout.session.completed` / `customer.subscription.updated` / `customer.subscription.deleted` / `invoice.payment_succeeded` / `invoice.payment_failed`
- Supabase の `subscriptions` がイベントに応じて更新されることを確認する。
