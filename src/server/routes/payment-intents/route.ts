import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { paymentBody } from "./schema";
import { createPaymentIntent } from "./service";

export const paymentIntents = new Hono().post(
  "/",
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
