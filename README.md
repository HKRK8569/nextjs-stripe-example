# nextjs-stripe-example

## 概要

Next.js と Stripe を使って、商品の出品から決済、購入履歴の確認までを試せるサンプルアプリです。商品一覧はログインせずに閲覧できます。Google アカウントでログインすると、商品の出品や購入ができます。

### 起動方法

dockerの起動
```bash
docker compose up
```
nextjsの起動

```bash
npm run dev
```

localでwebhookを受信するための準備
```bash
 stripe listen   --events payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled   --forward-to localhost:3000/api/webhooks/stripe
```