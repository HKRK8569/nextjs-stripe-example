"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import Stripe from "stripe";
import { MIN_CARD_AMOUNT_JPY } from "./constants";
import type { ProductPage, ProductWithPrice } from "./types";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "");

function isValidJpyAmount(amount: number | null): amount is number {
  return (
    amount !== null &&
    Number.isSafeInteger(amount) &&
    amount >= MIN_CARD_AMOUNT_JPY
  );
}

function getJpyPrice(
  price: Stripe.Product["default_price"]
): ProductWithPrice["price"] {
  if (!price || typeof price === "string") return { error: "missing" };
  if (price.currency !== "jpy") return { error: "currency" };
  if (!isValidJpyAmount(price.unit_amount)) return { error: "amount" };
  return { id: price.id, amount: price.unit_amount };
}

function refreshProductLists() {
  revalidatePath("/");
  revalidatePath("/list");
  redirect("/list");
}

export const createProduct = async (formData: FormData) => {
  const rawName = formData.get("name");
  const rawAmount = formData.get("amount");
  if (typeof rawName !== "string" || typeof rawAmount !== "string") return;

  const name = rawName.trim();
  const amount = Number(rawAmount);
  if (!name || !isValidJpyAmount(amount)) return;

  await stripe.products.create({
    name,
    default_price_data: {
      unit_amount: amount,
      currency: "jpy",
    },
  });
  refreshProductLists();
};

export const archiveProduct = async (formData: FormData) => {
  const id = formData.get("id") as string;
  // 価格が紐づいた商品はStripeのAPIでは削除できないため、アーカイブで対応する
  await stripe.products.update(id, { active: false });
  refreshProductLists();
};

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
    product,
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
  if (!customerId) return;

  const price = getJpyPrice(await stripe.prices.retrieve(priceId));
  if ("error" in price) return;

  const paymentIntent = await stripe.paymentIntents.create({
    amount: price.amount,
    currency: "jpy",
    customer: customerId,
  });
  if (!paymentIntent.client_secret) return;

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
