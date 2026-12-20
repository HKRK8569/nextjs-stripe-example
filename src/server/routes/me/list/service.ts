import { and, desc, eq, lt } from "drizzle-orm";
import { db } from "@/db";
import { listing, stripeCustomer } from "@/db/stripe-schema";
import { isInvalidRequest } from "@/server/modules/stripe/client";
import {
  createProduct,
  listProductsByIds,
  type Product,
  setProductActive,
} from "@/server/modules/stripe/products";
import type { NewListing } from "./schema";

const pageSize = 20;

function listingItem(id: number, product: Product) {
  const price = product.default_price;
  return {
    id,
    title: product.name,
    description: product.description,
    thumbnailUrl: `/api/me/list/${id}/thumbnail`,
    price: price && typeof price !== "string" ? price.unit_amount : null,
    status: product.active ? ("active" as const) : ("paused" as const),
  };
}

export class SellerListings {
  private constructor(private readonly customerId: string) {}

  static async forUser(userId: string) {
    const [seller] = await db
      .select({ customerId: stripeCustomer.customerId })
      .from(stripeCustomer)
      .where(eq(stripeCustomer.userId, userId));
    return seller ? new SellerListings(seller.customerId) : null;
  }

  private owned(id: number) {
    return and(eq(listing.customerId, this.customerId), eq(listing.id, id));
  }

  async list(before?: number) {
    const rows = await db
      .select({ id: listing.id, productId: listing.productId })
      .from(listing)
      .where(
        and(
          eq(listing.customerId, this.customerId),
          before ? lt(listing.id, before) : undefined
        )
      )
      .orderBy(desc(listing.id))
      .limit(pageSize + 1);

    const page = rows.slice(0, pageSize);
    const data = await listProductsByIds(
      page.map((row) => row.productId),
      pageSize
    );
    const products = new Map(data.map((product) => [product.id, product]));
    const items = page.flatMap(({ id, productId }) => {
      const product = products.get(productId);
      return product ? [listingItem(id, product)] : [];
    });
    return {
      items,
      next: rows.length > pageSize ? page[pageSize - 1].id : null,
    };
  }

  async create(input: NewListing) {
    // Stripeから応答が返らなかった場合も所有者を特定できるよう先にIDを登録する。
    const productId = `prod_${crypto.randomUUID().replaceAll("-", "")}`;
    const [row] = await db
      .insert(listing)
      .values({
        customerId: this.customerId,
        productId,
        thumbnail: input.thumbnail,
      })
      .returning({ id: listing.id });

    try {
      const product = await createProduct({
        productId,
        customerId: this.customerId,
        title: input.title,
        description: input.description,
        price: input.price,
      });
      return listingItem(row.id, product);
    } catch (error) {
      // 作成を拒否された場合だけ仮登録を取り消す。通信失敗時は成否が不明。
      if (isInvalidRequest(error)) {
        await db.delete(listing).where(this.owned(row.id));
      }
      throw error;
    }
  }

  async getThumbnail(id: number) {
    const [row] = await db
      .select({ thumbnail: listing.thumbnail })
      .from(listing)
      .where(this.owned(id));
    return row?.thumbnail;
  }

  async updateStatus(id: number, status: "active" | "paused" | "deleted") {
    const [row] = await db
      .select({ productId: listing.productId })
      .from(listing)
      .where(this.owned(id));
    if (!row) return false;

    // 価格付き商品はStripeに残す。非公開にできるまでは管理情報を消さない。
    await setProductActive(row.productId, status === "active");
    if (status === "deleted") await db.delete(listing).where(this.owned(id));
    return true;
  }
}
