import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { purchase } from "@/db/stripe-schema";
import { cancelUnpaidIntent } from "./stripe/payments";

export type PurchaseStatus = "pending" | "purchased";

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

export async function checkPurchase(
  customerId: string,
  productId: string,
  failedIntentId?: string
): Promise<PurchaseStatus | null> {
  const [row] = await db
    .select()
    .from(purchase)
    .where(
      and(
        eq(purchase.customerId, customerId),
        eq(purchase.productId, productId)
      )
    );
  if (!row) return null;
  if (row.purchasedAt) return "purchased";

  // 送信中にブラウザを閉じた場合も、未決済を確認できたものだけ解放する。
  const abandoned = Date.now() - row.createdAt.getTime() >= 30 * 60 * 1000;
  if (row.paymentIntentId) {
    if (!abandoned && failedIntentId !== row.paymentIntentId) return "pending";
    if (!(await cancelUnpaidIntent(row.paymentIntentId))) return "pending";
    await releaseCanceledPurchase(row.paymentIntentId);
  } else if (abandoned) {
    await db
      .delete(purchase)
      .where(and(eq(purchase.id, row.id), isNull(purchase.paymentIntentId)));
  } else {
    return "pending";
  }
  return (
    (await getPurchaseStatuses(customerId, [productId])).get(productId) ?? null
  );
}
