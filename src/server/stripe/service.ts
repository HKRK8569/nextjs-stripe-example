import Stripe from "stripe";
import { priceSchema } from "./schemas";
import type { ProductPage, ProductWithPrice } from "./types";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");

function getJpyPrice(
  price: Stripe.Product["default_price"]
): ProductWithPrice["price"] {
  if (!price || typeof price === "string") return { error: "missing" };
  const result = priceSchema.safeParse(price);
  if (result.success) return result.data;

  const invalidCurrency = result.error.issues.some(
    (issue) => issue.path[0] === "currency"
  );
  return { error: invalidCurrency ? "currency" : "unavailable" };
}

type ProductQuery = {
  after?: string | string[];
  before?: string | string[];
};

export const getProductList = async ({
  after,
  before,
}: ProductQuery = {}): Promise<ProductPage> => {
  const forward = typeof after === "string" && !!after && !before;
  const backward = typeof before === "string" && !!before && !after;

  let result: Stripe.ApiList<Stripe.Product>;
  try {
    result = await stripe.products.list({
      active: true,
      limit: 10,
      expand: ["data.default_price"],
      ...(forward && { starting_after: after }),
      ...(backward && { ending_before: before }),
    });
  } catch (error) {
    if (
      (forward || backward) &&
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      (error.code === "resource_missing" ||
        error.param === "starting_after" ||
        error.param === "ending_before")
    ) {
      return getProductList();
    }
    throw error;
  }

  // アーカイブなどで移動先がなくなった場合は先頭に戻す。
  if ((forward || backward) && !result.data.length) {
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
};

export const createPaymentIntent = async (priceId: string) => {
  // 固定のデモユーザーで決済する（実運用ではログインユーザーに紐づくCustomerを使う）
  const customerId = process.env.STRIPE_CUSTOMER_ID;
  if (!customerId) throw new Error("STRIPE_CUSTOMER_ID is required");

  let stripePrice: Stripe.Price;
  try {
    stripePrice = await stripe.prices.retrieve(priceId);
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeInvalidRequestError &&
      error.code === "resource_missing"
    ) {
      return;
    }
    throw error;
  }
  const price = getJpyPrice(stripePrice);
  if ("error" in price) return;

  const paymentIntent = await stripe.paymentIntents.create({
    amount: price.amount,
    currency: "jpy",
    customer: customerId,
  });
  if (!paymentIntent.client_secret) {
    throw new Error("Missing PaymentIntent client secret");
  }

  // Payment Elementで保存済みカードの表示・保存・削除を有効にする
  const customerSession = await stripe.customerSessions.create({
    customer: customerId,
    components: {
      payment_element: {
        enabled: true,
        features: {
          payment_method_redisplay: "enabled",
          payment_method_save: "enabled",
          payment_method_save_usage: "off_session",
          payment_method_remove: "enabled",
        },
      },
    },
  });

  return {
    clientSecret: paymentIntent.client_secret,
    customerSessionClientSecret: customerSession.client_secret,
  };
};
