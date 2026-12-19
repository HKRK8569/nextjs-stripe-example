import type { User } from "better-auth";
import { eq } from "drizzle-orm";
import Stripe from "stripe";
import { db } from "@/db";
import { stripeCustomer } from "@/db/stripe-schema";

export async function createStripeCustomer(
  user: Pick<User, "id" | "email" | "name">
) {
  let customerId: string | undefined;
  try {
    const [existing] = await db
      .select({ customerId: stripeCustomer.customerId })
      .from(stripeCustomer)
      .where(eq(stripeCustomer.userId, user.id));
    if (existing) return;

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", {
      timeout: 5000,
      maxNetworkRetries: 1,
    });
    const customer = await stripe.customers.create(
      { email: user.email, name: user.name, metadata: { userId: user.id } },
      { idempotencyKey: `create-customer:${user.id}` }
    );
    customerId = customer.id;
    await db.insert(stripeCustomer).values({ userId: user.id, customerId });
  } catch (error) {
    // ユーザーは作成済みなので、Stripe との連携失敗でログインを中断しない。
    console.error("Stripe Customer の作成または保存に失敗しました", {
      userId: user.id,
      customerId,
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
}
