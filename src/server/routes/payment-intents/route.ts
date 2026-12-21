import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { requireAuth } from "@/server/middleware/auth";
import { getCustomerId } from "@/server/modules/listings";
import { paymentBody } from "./schema";
import { createPaymentIntent } from "./service";

export const paymentIntents = new Hono().post(
  "/",
  requireAuth,
  zValidator("json", paymentBody, (result, c) => {
    if (!result.success) return c.json({ error: "価格IDが不正です。" }, 400);
  }),
  async (c) => {
    const customerId = await getCustomerId(c.var.userId);
    if (!customerId)
      return c.json({ error: "Stripeの顧客情報が未登録です。" }, 409);
    const { priceId } = c.req.valid("json");
    const result = await createPaymentIntent(priceId, customerId);
    if (result === "own")
      return c.json({ error: "自分の出品は購入できません。" }, 403);
    if (!result) return c.json({ error: "決済を開始できません。" }, 422);
    return c.json(result, 201);
  }
);
