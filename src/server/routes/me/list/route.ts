import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { requireAuth } from "@/server/middleware/auth";
import type { SellerListings } from "@/server/services/listings";
import {
  listingForm,
  listingParams,
  listingQuery,
  listingUpdate,
} from "./schema";
import { makeThumbnail, maxFileSize } from "./upload";

const params = zValidator("param", listingParams, (result, c) => {
  if (!result.success) return c.json({ error: "出品IDが不正です。" }, 400);
});
const missing = { error: "出品が見つかりません。" };

export const listings = new Hono<{ Variables: { seller: SellerListings } }>()
  .use("*", requireAuth)
  .use("*", async (c, next) => {
    const { SellerListings } = await import("@/server/services/listings");
    const seller = await SellerListings.forUser(c.var.userId);
    if (!seller)
      return c.json({ error: "Stripeの顧客情報が未登録です。" }, 409);
    c.set("seller", seller);
    await next();
  })
  .get(
    "/",
    zValidator("query", listingQuery, (result, c) => {
      if (!result.success)
        return c.json({ error: "ページ指定が不正です。" }, 400);
    }),
    async (c) => {
      return c.json(await c.var.seller.list(c.req.valid("query").before));
    }
  )
  .post(
    "/",
    bodyLimit({
      maxSize: maxFileSize + 64 * 1024,
      onError: (c) =>
        c.json({ error: "アップロード容量を超えています。" }, 413),
    }),
    zValidator("form", listingForm, (result, c) => {
      if (!result.success)
        return c.json({ error: "出品内容が不正です。" }, 400);
    }),
    async (c) => {
      const input = c.req.valid("form");
      if (input.thumbnail.size > maxFileSize) {
        return c.json({ error: "画像は4MiB以下にしてください。" }, 413);
      }
      const thumbnail = await makeThumbnail(input.thumbnail);
      if (!thumbnail) return c.json({ error: "画像を読み取れません。" }, 400);
      const item = await c.var.seller.create({ ...input, thumbnail });
      return c.json(item, 201);
    }
  )
  .get("/:id/thumbnail", params, async (c) => {
    const thumbnail = await c.var.seller.getThumbnail(c.req.valid("param").id);
    if (!thumbnail) return c.json(missing, 404);
    c.header("Content-Type", "image/webp");
    c.header("X-Content-Type-Options", "nosniff");
    return c.body(new Uint8Array(thumbnail));
  })
  .patch(
    "/:id",
    params,
    zValidator("json", listingUpdate, (result, c) => {
      if (!result.success)
        return c.json({ error: "出品状態が不正です。" }, 400);
    }),
    async (c) => {
      const found = await c.var.seller.updateStatus(
        c.req.valid("param").id,
        c.req.valid("json").status
      );
      return found ? c.body(null, 204) : c.json(missing, 404);
    }
  )
  .delete("/:id", params, async (c) => {
    const found = await c.var.seller.updateStatus(
      c.req.valid("param").id,
      "deleted"
    );
    return found ? c.body(null, 204) : c.json(missing, 404);
  });
