import {
  getPriceWithProduct,
  startPayment,
} from "@/server/modules/stripe/payments";
import { getJpyPrice } from "@/server/modules/stripe/schemas";

export async function createPaymentIntent(priceId: string) {
  // 固定のデモユーザーで決済する（実運用ではログインユーザーに紐づくCustomerを使う）
  const customerId = process.env.STRIPE_CUSTOMER_ID;
  if (!customerId) throw new Error("STRIPE_CUSTOMER_ID is required");

  const stripePrice = await getPriceWithProduct(priceId);
  if (!stripePrice) return;

  // 出品停止後もPriceは有効な場合があるため、商品自体の公開状態も確認する。
  const product = stripePrice.product;
  if (typeof product === "string" || product.deleted || !product.active) return;

  const price = getJpyPrice(stripePrice);
  if ("error" in price) return;

  return startPayment(customerId, price.amount);
}
