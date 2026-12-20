import { getPrice, startPayment } from "@/server/modules/stripe/payments";
import { getJpyPrice } from "@/server/modules/stripe/schemas";

export async function createPaymentIntent(priceId: string) {
  // 固定のデモユーザーで決済する（実運用ではログインユーザーに紐づくCustomerを使う）
  const customerId = process.env.STRIPE_CUSTOMER_ID;
  if (!customerId) throw new Error("STRIPE_CUSTOMER_ID is required");

  const stripePrice = await getPrice(priceId);
  if (!stripePrice) return;

  const price = getJpyPrice(stripePrice);
  if ("error" in price) return;

  return startPayment(customerId, price.amount);
}
