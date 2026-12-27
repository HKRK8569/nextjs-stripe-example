import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { auth } from "@/server/auth";
import { getCustomerId } from "@/server/repositories/stripe-customers";
import { getProductList } from "@/server/services/products";
import { productQuery } from "./schema";

export const products = new Hono().get(
  "/",
  zValidator("query", productQuery),
  async (c) => {
    c.header("Cache-Control", "private, no-store");
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    const customerId = session
      ? await getCustomerId(session.user.id)
      : undefined;
    const page = await getProductList(c.req.valid("query"), customerId);
    const viewer = !session ? "guest" : customerId ? "buyer" : "unlinked";
    return c.json({ ...page, viewer } as const);
  }
);
