import { getPrice, startPayment } from "@/server/modules/stripe/payments";
import { listActiveProducts } from "@/server/modules/stripe/products";
import { getJpyPrice } from "@/server/modules/stripe/schemas";
import type { ProductPage } from "./types";

const pageSize = 10;

type ProductQuery = {
  after?: string | string[];
  before?: string | string[];
};

export async function getProductList({
  after,
  before,
}: ProductQuery = {}): Promise<ProductPage> {
  const forward = typeof after === "string" && !!after && !before;
  const backward = typeof before === "string" && !!before && !after;
  const result = await listActiveProducts({
    limit: pageSize,
    after: forward ? after : undefined,
    before: backward ? before : undefined,
  });

  // カーソルが無効、または移動先が空になった場合は先頭に戻す。
  if (!result || ((forward || backward) && !result.data.length)) {
    return getProductList();
  }

  const { data, has_more } = result;
  const items = data.map((product) => ({
    product: { id: product.id, name: product.name },
    price: getJpyPrice(product.default_price),
  }));

  // has_more はリクエストで指定した方向に続きがあるかを表す。
  return {
    items,
    previous: forward || (backward && has_more) ? data[0]?.id : undefined,
    next: backward || has_more ? data.at(-1)?.id : undefined,
  };
}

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
