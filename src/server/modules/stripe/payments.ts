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

type PaymentAttempt = {
  customerId: string;
  amount: number;
  productId: string;
  productName: string;
  attemptId: string;
};

export async function startPayment(attempt: PaymentAttempt) {
  const { customerId, amount, productId, productName, attemptId } = attempt;
  const paymentIntent = await getStripe().paymentIntents.create(
    {
      amount,
      currency: "jpy",
      customer: customerId,
      metadata: { productId, productName, attemptId },
    },
    {
      idempotencyKey: `purchase:${customerId}:${attemptId}`,
      maxNetworkRetries: 2,
    }
  );
  if (!paymentIntent.client_secret) {
    throw new Error("Missing PaymentIntent client secret");
  }
  return {
    paymentIntentId: paymentIntent.id,
    clientSecret: paymentIntent.client_secret,
  };
}

// APIの応答がブラウザに届かなかった場合だけ、同じ試行の未決済Intentを再利用する。
export async function resumePayment(id: string, attempt: PaymentAttempt) {
  const intent = await getStripe().paymentIntents.retrieve(id);
  if (
    intent.customer !== attempt.customerId ||
    intent.metadata.attemptId !== attempt.attemptId ||
    intent.metadata.productId !== attempt.productId ||
    intent.amount !== attempt.amount ||
    intent.currency !== "jpy" ||
    intent.status !== "requires_payment_method" ||
    intent.last_payment_error ||
    !intent.client_secret
  )
    return;
  return { paymentIntentId: intent.id, clientSecret: intent.client_secret };
}

export async function getPaymentResult(id: string, customerId: string) {
  try {
    const intent = await getStripe().paymentIntents.retrieve(id);
    // URLの決済IDだけでは本人の支払いか判断できない。
    if (
      intent.customer !== customerId ||
      intent.currency !== "jpy" ||
      !intent.metadata.productId ||
      !intent.metadata.attemptId
    )
      return null;

    return {
      status: intent.status,
      productName: intent.metadata.productName,
      amount:
        intent.status === "succeeded" ? intent.amount_received : intent.amount,
    };
  } catch (error) {
    if (isInvalidRequest(error) && error.code === "resource_missing")
      return null;
    throw error;
  }
}

export async function createCustomerSession(customerId: string) {
  // Payment Elementで保存済みカードの表示・保存・削除を有効にする
  const customerSession = await getStripe().customerSessions.create({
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

  return { customerSessionClientSecret: customerSession.client_secret };
}

// 支払失敗後も同じclient_secretで再決済できるため、取り消しを確認してから再購入を許可する。
export async function cancelUnpaidIntent(id: string) {
  const stripe = getStripe();
  const intent = await stripe.paymentIntents.retrieve(id);
  if (intent.status === "canceled") return true;
  if (
    intent.status !== "requires_payment_method" &&
    intent.status !== "requires_confirmation"
  )
    return false;
  const canceled = await stripe.paymentIntents.cancel(id);
  return canceled.status === "canceled";
}
