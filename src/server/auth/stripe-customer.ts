import type { User } from "better-auth";
import { createCustomer } from "@/server/modules/stripe/customers";
import {
  getCustomerId,
  linkStripeCustomer,
} from "@/server/repositories/stripe-customers";

export async function createStripeCustomer(
  user: Pick<User, "id" | "email" | "name">
) {
  let customerId: string | undefined;
  try {
    if ((await getCustomerId(user.id)) !== undefined) return;

    const customer = await createCustomer(user);
    customerId = customer.id;
    await linkStripeCustomer(user.id, customerId);
  } catch (error) {
    // ユーザーは作成済みなので、Stripe との連携失敗でログインを中断しない。
    console.error("Stripe Customer の作成または保存に失敗しました", {
      userId: user.id,
      customerId,
      error: error instanceof Error ? error.name : "UnknownError",
    });
  }
}
