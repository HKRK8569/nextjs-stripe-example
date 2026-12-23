import { Hono } from "hono";
import Stripe from "stripe";
import {
  completePurchase,
  handleFailedPayment,
  releaseCanceledPurchase,
} from "@/server/modules/purchases";

export const stripeWebhook = new Hono().post("/", async (c) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    console.error("STRIPE_WEBHOOK_SECRET が未設定です。");
    return c.json({ error: "Webhookの設定が不完全です。" }, 500);
  }

  const signature = c.req.header("Stripe-Signature");
  if (!signature) return c.json({ error: "署名がありません。" }, 400);

  // 署名検証にはJSONパース前のリクエスト本文が必要。
  const payload = await c.req.text();
  let event: Stripe.Event;
  try {
    event = Stripe.webhooks.constructEvent(payload, signature, secret);
  } catch (error) {
    if (
      error instanceof Stripe.errors.StripeSignatureVerificationError ||
      error instanceof SyntaxError
    ) {
      return c.json({ error: "Webhookが不正です。" }, 400);
    }
    throw error;
  }

  if (event.type === "payment_intent.succeeded") {
    const payment = event.data.object;
    const customerId =
      typeof payment.customer === "string"
        ? payment.customer
        : payment.customer?.id;
    if (customerId && payment.currency === "jpy") {
      await completePurchase(payment.id, customerId, payment.amount_received);
    }
    console.info(event.type, {
      eventId: event.id,
      paymentIntentId: payment.id,
      amountReceived: payment.amount_received,
      currency: payment.currency,
    });
  } else if (event.type === "payment_intent.canceled") {
    await releaseCanceledPurchase(event.data.object.id);
  } else if (event.type === "payment_intent.payment_failed") {
    await handleFailedPayment(event.data.object.id);
  }

  return c.json({ received: true });
});
