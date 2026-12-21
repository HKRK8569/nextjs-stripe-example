import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { listing, stripeCustomer } from "@/db/stripe-schema";
import type { Product } from "./stripe/products";

export async function getCustomerId(userId: string) {
  const [row] = await db
    .select({ customerId: stripeCustomer.customerId })
    .from(stripeCustomer)
    .where(eq(stripeCustomer.userId, userId));
  return row?.customerId;
}

export async function getListingPreviews(productIds: string[]) {
  const rows = await db
    .select({
      productId: listing.productId,
      customerId: listing.customerId,
      thumbnail: listing.thumbnail,
    })
    .from(listing)
    .where(inArray(listing.productId, productIds));
  return new Map(rows.map((row) => [row.productId, row]));
}

export async function getSellerId(productId: string) {
  const [row] = await db
    .select({ customerId: listing.customerId })
    .from(listing)
    .where(eq(listing.productId, productId));
  return row?.customerId;
}

export function isOwnProduct(
  product: Product,
  sellerId: string | undefined,
  customerId: string | undefined
) {
  return (
    !!customerId &&
    (sellerId === customerId ||
      product.metadata?.sellerCustomerId === customerId)
  );
}
