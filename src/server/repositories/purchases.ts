import { and, desc, eq, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import { listing, purchase } from "@/db/stripe-schema";

export type PurchaseStatus = "pending" | "purchased";

export async function listCompletedPurchases(
  customerId: string,
  limit: number,
  before?: number
) {
  return db
    .select({
      id: purchase.id,
      productId: purchase.productId,
      amount: purchase.amount,
      purchasedAt: sql`${purchase.purchasedAt}`.mapWith(purchase.purchasedAt),
      thumbnail: listing.thumbnail,
    })
    .from(purchase)
    // 出品が削除された後も購入済みの商品は残す。
    .leftJoin(listing, eq(listing.productId, purchase.productId))
    .where(
      and(
        eq(purchase.customerId, customerId),
        isNotNull(purchase.purchasedAt),
        before ? lt(purchase.id, before) : undefined
      )
    )
    .orderBy(desc(purchase.id))
    .limit(limit);
}

export async function getPurchaseStatuses(
  customerId: string,
  productIds: string[]
) {
  const rows = await db
    .select({
      productId: purchase.productId,
      purchasedAt: purchase.purchasedAt,
    })
    .from(purchase)
    .where(
      and(
        eq(purchase.customerId, customerId),
        inArray(purchase.productId, productIds)
      )
    );
  return new Map<string, PurchaseStatus>(
    rows.map((row) => [
      row.productId,
      row.purchasedAt ? "purchased" : "pending",
    ])
  );
}

function purchaseByBuyerAndProduct(customerId: string, productId: string) {
  return and(
    eq(purchase.customerId, customerId),
    eq(purchase.productId, productId)
  );
}

export async function getPurchase(customerId: string, productId: string) {
  const [row] = await db
    .select()
    .from(purchase)
    .where(purchaseByBuyerAndProduct(customerId, productId));
  return row;
}

type NewPurchase = Pick<
  typeof purchase.$inferInsert,
  "customerId" | "productId" | "amount"
>;

export async function reservePurchase(input: NewPurchase) {
  const [row] = await db
    .insert(purchase)
    .values(input)
    .onConflictDoNothing()
    .returning({ id: purchase.id });
  return row?.id;
}

export async function getPendingPaymentIntentId(
  customerId: string,
  productId: string
) {
  const [row] = await db
    .select({ paymentIntentId: purchase.paymentIntentId })
    .from(purchase)
    .where(
      and(
        purchaseByBuyerAndProduct(customerId, productId),
        isNull(purchase.purchasedAt)
      )
    );
  return row?.paymentIntentId;
}

function unassignedPurchase(id: number) {
  return and(eq(purchase.id, id), isNull(purchase.paymentIntentId));
}

export async function attachPaymentIntent(id: number, paymentIntentId: string) {
  const [row] = await db
    .update(purchase)
    .set({ paymentIntentId })
    .where(unassignedPurchase(id))
    .returning({ id: purchase.id });
  return !!row;
}

export async function deleteUnassignedPurchase(id: number) {
  await db.delete(purchase).where(unassignedPurchase(id));
}

function pendingPurchaseByIntent(paymentIntentId: string) {
  return and(
    eq(purchase.paymentIntentId, paymentIntentId),
    isNull(purchase.purchasedAt)
  );
}

export async function hasPendingPurchase(paymentIntentId: string) {
  const [row] = await db
    .select({ id: purchase.id })
    .from(purchase)
    .where(pendingPurchaseByIntent(paymentIntentId));
  return !!row;
}

export async function completePurchase(
  paymentIntentId: string,
  customerId: string,
  amount: number
) {
  // 同じWebhookが再送されても確定時刻を変更しない。
  await db
    .update(purchase)
    .set({ purchasedAt: new Date() })
    .where(
      and(
        pendingPurchaseByIntent(paymentIntentId),
        eq(purchase.customerId, customerId),
        eq(purchase.amount, amount)
      )
    );
}

export async function releaseCanceledPurchase(paymentIntentId: string) {
  await db.delete(purchase).where(pendingPurchaseByIntent(paymentIntentId));
}
