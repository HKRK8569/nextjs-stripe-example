import { getSellerId, isOwnProduct } from "@/server/modules/listings";
import {
  getPriceWithProduct,
  startPayment,
} from "@/server/modules/stripe/payments";
import { getJpyPrice } from "@/server/modules/stripe/schemas";

export async function createPaymentIntent(priceId: string, customerId: string) {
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

  return startPayment(customerId, price.amount);
}
