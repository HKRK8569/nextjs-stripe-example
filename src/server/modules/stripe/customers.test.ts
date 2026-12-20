import { expect, it, vi } from "vitest";
import { createCustomer } from "./customers";

const create = vi.hoisted(() => vi.fn());
vi.mock("./client", () => ({
  getStripe: () => ({ customers: { create } }),
}));

it("ユーザーIDを使って顧客作成の重複を防ぐ", async () => {
  const user = { id: "user_1", name: "田中 花子", email: "hanako@example.com" };
  create.mockResolvedValue({ id: "cus_test" });
  expect(await createCustomer(user)).toEqual({ id: "cus_test" });
  expect(create).toHaveBeenCalledWith(
    { name: user.name, email: user.email, metadata: { userId: user.id } },
    {
      idempotencyKey: `create-customer:${user.id}`,
      timeout: 5000,
      maxNetworkRetries: 1,
    }
  );
});
