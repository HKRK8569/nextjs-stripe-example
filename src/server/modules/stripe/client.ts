import Stripe from "stripe";

let client: Stripe | undefined;

// 認証だけを使う場合はStripeの設定を必要としない。
export function getStripe() {
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY || "");
  return client;
}

export function isInvalidRequest(error: unknown) {
  return error instanceof Stripe.errors.StripeInvalidRequestError;
}
