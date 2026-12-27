import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { requireAuth } from "@/server/middleware/auth";
import { getCustomerId } from "@/server/repositories/stripe-customers";
import { getPurchasedProducts } from "@/server/services/purchases";
import { purchaseQuery } from "./schema";

export const purchases = new Hono().get(
  "/",
  requireAuth,
  zValidator("query", purchaseQuery, (result, c) => {
    if (!result.success)
      return c.json({ error: "ページ指定が不正です。" }, 400);
  }),
  async (c) => {
    const customerId = await getCustomerId(c.var.userId);
    if (!customerId)
      return c.json({ error: "Stripeの顧客情報が未登録です。" }, 409);
    return c.json(
      await getPurchasedProducts(customerId, c.req.valid("query").before)
    );
  }
);
