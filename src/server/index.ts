import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { listings } from "./routes/me/list/route";
import { purchases } from "./routes/me/purchases/route";
import { paymentIntents } from "./routes/payment-intents/route";
import { products } from "./routes/products/route";
import { stripeWebhook } from "./routes/webhooks/stripe/route";

export const app = new Hono()
  .basePath("/api")
  .route("/products", products)
  .route("/payment-intents", paymentIntents)
  .route("/webhooks/stripe", stripeWebhook)
  .route("/me/list", listings)
  .route("/me/purchases", purchases);

app.notFound((c) => c.json({ error: "APIが見つかりません。" }, 404));

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: "リクエストが不正です。" }, error.status);
  }
  console.error("APIエラー", c.req.path, error.name);
  return c.json({ error: "処理に失敗しました。" }, 500);
});

export type AppType = typeof app;
