import type Stripe from "stripe";
import { cancelUnpaidIntent } from "@/server/modules/stripe/payments";
import {
  completePurchase,
  hasPendingPurchase,
  releaseCanceledPurchase,
} from "@/server/repositories/purchases";

export async function handleStripeEvent(event: Stripe.Event) {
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
    const id = event.data.object.id;
    if ((await hasPendingPurchase(id)) && (await cancelUnpaidIntent(id))) {
      await releaseCanceledPurchase(id);
    }
  }
}
