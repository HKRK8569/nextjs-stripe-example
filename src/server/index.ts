import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { createPaymentIntent, getProductList } from "./stripe/service";

const cursor = z.union([z.string(), z.array(z.string())]).optional();
const productQuery = z.object({ after: cursor, before: cursor });
const paymentBody = z.strictObject({
  priceId: z.string().regex(/^price_[a-zA-Z0-9_]+$/).max(255),
});

export const app = new Hono()
  .basePath("/api")
  .get("/products", zValidator("query", productQuery), async (c) => {
    const page = await getProductList(c.req.valid("query"));
    return c.json(page);
  })
  .post(
    "/payment-intents",
    zValidator("json", paymentBody, (result, c) => {
      if (!result.success) return c.json({ error: "価格IDが不正です。" }, 400);
    }),
    async (c) => {
      c.header("Cache-Control", "no-store");
      const { priceId } = c.req.valid("json");
      const result = await createPaymentIntent(priceId);
      if (!result) return c.json({ error: "決済を開始できません。" }, 422);
      return c.json(result, 201);
    }
  );

app.notFound((c) => c.json({ error: "APIが見つかりません。" }, 404));

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: "リクエストが不正です。" }, error.status);
  }
  console.error("APIエラー", c.req.path, error.name);
  return c.json({ error: "処理に失敗しました。" }, 500);
});

export type AppType = typeof app;
