import { getStripe } from "./client";

export function createCustomer(user: {
  id: string;
  email: string;
  name: string;
}) {
  return getStripe().customers.create(
    { email: user.email, name: user.name, metadata: { userId: user.id } },
    {
      idempotencyKey: `create-customer:${user.id}`,
      timeout: 5000,
      maxNetworkRetries: 1,
    }
  );
}
