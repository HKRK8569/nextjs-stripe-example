import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { requireAuth } from "@/server/middleware/auth";
import { getCustomerId } from "@/server/modules/listings";
import { checkPurchase } from "@/server/modules/purchases";
import {
  createCustomerSession,
  getPaymentResult,
} from "@/server/modules/stripe/payments";
import { paymentBody, resultBody, statusBody } from "./schema";
import { createPaymentIntent } from "./service";

export const paymentIntents = new Hono<{ Variables: { customerId: string } }>()
  .use("*", requireAuth)
  .use("*", async (c, next) => {
    const customerId = await getCustomerId(c.var.userId);
    if (!customerId)
      return c.json({ error: "Stripeの顧客情報が未登録です。" }, 409);
    c.set("customerId", customerId);
    await next();
  })
  .post("/session", async (c) => {
    return c.json(await createCustomerSession(c.var.customerId), 201);
  })
  .post("/result", zValidator("json", resultBody), async (c) => {
    const { paymentIntentId } = c.req.valid("json");
    const payment = await getPaymentResult(paymentIntentId, c.var.customerId);
    if (!payment) return c.json({ error: "決済が見つかりません。" }, 404);
    return c.json(payment, 200);
  })
  .post("/status", zValidator("json", statusBody), async (c) => {
    const { productId, failedIntentId } = c.req.valid("json");
    const status = await checkPurchase(
      c.var.customerId,
      productId,
      failedIntentId
    );
    return c.json({ status });
  })
  .post(
    "/",
    zValidator("json", paymentBody, (result, c) => {
      if (!result.success)
        return c.json({ error: "決済リクエストが不正です。" }, 400);
    }),
    async (c) => {
      const { priceId, attemptId } = c.req.valid("json");
      const result = await createPaymentIntent(
        priceId,
        c.var.customerId,
        attemptId
      );
      if (result === "own")
        return c.json({ error: "自分の出品は購入できません。" }, 403);
      if (result === "duplicate")
        return c.json({ error: "この商品は購入中または購入済みです。" }, 409);
      if (!result) return c.json({ error: "決済を開始できません。" }, 422);
      return c.json(result, 201);
    }
  );
