import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { purchase } from "@/db/stripe-schema";
import { cancelUnpaidIntent } from "./stripe/payments";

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
        eq(purchase.paymentIntentId, paymentIntentId),
        eq(purchase.customerId, customerId),
        eq(purchase.amount, amount),
        isNull(purchase.purchasedAt)
      )
    );
}

export async function releaseCanceledPurchase(paymentIntentId: string) {
  await db
    .delete(purchase)
    .where(
      and(
        eq(purchase.paymentIntentId, paymentIntentId),
        isNull(purchase.purchasedAt)
      )
    );
}

export async function handleFailedPayment(paymentIntentId: string) {
  const [row] = await db
    .select({ id: purchase.id })
    .from(purchase)
    .where(
      and(
        eq(purchase.paymentIntentId, paymentIntentId),
        isNull(purchase.purchasedAt)
      )
    );
  if (row && (await cancelUnpaidIntent(paymentIntentId))) {
    await releaseCanceledPurchase(paymentIntentId);
  }
}
