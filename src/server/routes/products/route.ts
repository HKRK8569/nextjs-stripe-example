import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { productQuery } from "./schema";
import { getProductList } from "./service";

export const products = new Hono().get(
  "/",
  zValidator("query", productQuery),
  async (c) => c.json(await getProductList(c.req.valid("query")))
);
