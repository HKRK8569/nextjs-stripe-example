import { getStripe, isInvalidRequest } from "./client";

export async function getPriceWithProduct(priceId: string) {
  try {
    return await getStripe().prices.retrieve(priceId, { expand: ["product"] });
  } catch (error) {
    if (isInvalidRequest(error) && error.code === "resource_missing")
      return null;
    throw error;
  }
}

export async function startPayment(customerId: string, amount: number) {
  const stripe = getStripe();
  const paymentIntent = await stripe.paymentIntents.create({
    amount,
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
}
