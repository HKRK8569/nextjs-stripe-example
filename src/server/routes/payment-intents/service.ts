import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { purchase } from "@/db/stripe-schema";
import { getSellerId, isOwnProduct } from "@/server/modules/listings";
import {
  getPriceWithProduct,
  resumePayment,
  startPayment,
} from "@/server/modules/stripe/payments";
import { getJpyPrice } from "@/server/modules/stripe/schemas";

export async function createPaymentIntent(
  priceId: string,
  customerId: string,
  attemptId?: string
) {
  const stripePrice = await getPriceWithProduct(priceId);
  if (!stripePrice) return;

  // 出品停止後もPriceは有効な場合があるため、商品自体の公開状態も確認する。
  const product = stripePrice.product;
  if (typeof product === "string" || product.deleted || !product.active) return;

  const price = getJpyPrice(stripePrice);
  if ("error" in price) return;

  // 価格IDを直接指定された場合も、Stripeから取得した商品の所有者を確認する。
  const sellerId = await getSellerId(product.id);
  if (isOwnProduct(product, sellerId, customerId)) return "own";

  // 同じ商品の別価格や別タブから同時に送信されても、決済を作れるのは1件だけ。
  const [row] = await db
    .insert(purchase)
    .values({ customerId, productId: product.id, amount: price.amount })
    .onConflictDoNothing()
    .returning({ id: purchase.id });
  const attempt = {
    customerId,
    productId: product.id,
    productName: product.name,
    amount: price.amount,
    attemptId: attemptId ?? crypto.randomUUID(),
  };
  if (!row) {
    if (!attemptId) return "duplicate";
    const [pending] = await db
      .select({ paymentIntentId: purchase.paymentIntentId })
      .from(purchase)
      .where(
        and(
          eq(purchase.customerId, customerId),
          eq(purchase.productId, product.id),
          isNull(purchase.purchasedAt)
        )
      );
    if (!pending?.paymentIntentId) return "duplicate";
    return (
      (await resumePayment(pending.paymentIntentId, attempt)) ?? "duplicate"
    );
  }

  const unassigned = and(
    eq(purchase.id, row.id),
    isNull(purchase.paymentIntentId)
  );
  try {
    const payment = await startPayment(attempt);
    const [saved] = await db
      .update(purchase)
      .set({ paymentIntentId: payment.paymentIntentId })
      .where(unassigned)
      .returning({ id: purchase.id });
    if (!saved) throw new Error("Purchase expired");
    return payment;
  } catch (error) {
    // client_secret を返す前に失敗した仮登録だけを取り消す。
    await db.delete(purchase).where(unassigned);
    throw error;
  }
}
