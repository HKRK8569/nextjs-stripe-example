import {
  cancelUnpaidIntent,
  getPriceWithProduct,
  resumePayment,
  startPayment,
} from "@/server/modules/stripe/payments";
import { isOwnProduct } from "@/server/modules/stripe/products";
import { getJpyPrice } from "@/server/modules/stripe/schemas";
import { getSellerId } from "@/server/repositories/listings";
import {
  attachPaymentIntent,
  deleteUnassignedPurchase,
  getPendingPaymentIntentId,
  getPurchase,
  getPurchaseStatuses,
  type PurchaseStatus,
  releaseCanceledPurchase,
  reservePurchase,
} from "@/server/repositories/purchases";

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
  const purchaseId = await reservePurchase({
    customerId,
    productId: product.id,
    amount: price.amount,
  });
  const attempt = {
    customerId,
    productId: product.id,
    productName: product.name,
    amount: price.amount,
    attemptId: attemptId ?? crypto.randomUUID(),
  };
  if (purchaseId === undefined) {
    if (!attemptId) return "duplicate";
    const intentId = await getPendingPaymentIntentId(customerId, product.id);
    if (!intentId) return "duplicate";
    return (await resumePayment(intentId, attempt)) ?? "duplicate";
  }

  try {
    const payment = await startPayment(attempt);
    const saved = await attachPaymentIntent(
      purchaseId,
      payment.paymentIntentId
    );
    if (!saved) throw new Error("Purchase expired");
    return payment;
  } catch (error) {
    // client_secret を返す前に失敗した仮登録だけを取り消す。
    await deleteUnassignedPurchase(purchaseId);
    throw error;
  }
}

export async function checkPurchase(
  customerId: string,
  productId: string,
  failedIntentId?: string
): Promise<PurchaseStatus | null> {
  const row = await getPurchase(customerId, productId);
  if (!row) return null;
  if (row.purchasedAt) return "purchased";

  // 送信中にブラウザを閉じた場合も、未決済を確認できたものだけ解放する。
  const abandoned = Date.now() - row.createdAt.getTime() >= 30 * 60 * 1000;
  if (row.paymentIntentId) {
    if (!abandoned && failedIntentId !== row.paymentIntentId) return "pending";
    if (!(await cancelUnpaidIntent(row.paymentIntentId))) return "pending";
    await releaseCanceledPurchase(row.paymentIntentId);
  } else if (abandoned) {
    await deleteUnassignedPurchase(row.id);
  } else {
    return "pending";
  }
  return (
    (await getPurchaseStatuses(customerId, [productId])).get(productId) ?? null
  );
}
