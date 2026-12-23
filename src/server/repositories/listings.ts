import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { db } from "@/db";
import { listing } from "@/db/stripe-schema";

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

export async function listSellerListings(
  customerId: string,
  limit: number,
  before?: number
) {
  return db
    .select({ id: listing.id, productId: listing.productId })
    .from(listing)
    .where(
      and(
        eq(listing.customerId, customerId),
        before ? lt(listing.id, before) : undefined
      )
    )
    .orderBy(desc(listing.id))
    .limit(limit);
}

export async function insertListing(input: typeof listing.$inferInsert) {
  const [row] = await db
    .insert(listing)
    .values(input)
    .returning({ id: listing.id });
  return row.id;
}

function ownedListing(customerId: string, id: number) {
  return and(eq(listing.customerId, customerId), eq(listing.id, id));
}

export async function getOwnedListingThumbnail(customerId: string, id: number) {
  const [row] = await db
    .select({ thumbnail: listing.thumbnail })
    .from(listing)
    .where(ownedListing(customerId, id));
  return row?.thumbnail;
}

export async function getOwnedProductId(customerId: string, id: number) {
  const [row] = await db
    .select({ productId: listing.productId })
    .from(listing)
    .where(ownedListing(customerId, id));
  return row?.productId;
}

export async function deleteOwnedListing(customerId: string, id: number) {
  await db.delete(listing).where(ownedListing(customerId, id));
}
