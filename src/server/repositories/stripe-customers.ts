import { eq } from "drizzle-orm";
import { db } from "@/db";
import { stripeCustomer } from "@/db/stripe-schema";

export async function getCustomerId(userId: string) {
  const [row] = await db
    .select({ customerId: stripeCustomer.customerId })
    .from(stripeCustomer)
    .where(eq(stripeCustomer.userId, userId));
  return row?.customerId;
}

export async function linkStripeCustomer(userId: string, customerId: string) {
  await db.insert(stripeCustomer).values({ userId, customerId });
}
