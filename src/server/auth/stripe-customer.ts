import type { User } from "better-auth";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stripeCustomer } from "@/db/stripe-schema";
import { createCustomer } from "@/server/modules/stripe/customers";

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

    const customer = await createCustomer(user);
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
