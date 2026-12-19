import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { createStripeCustomer } from "./stripe-customer";

const createCustomer = vi.hoisted(() => vi.fn());
const findCustomer = vi.hoisted(() => vi.fn());
const saveCustomer = vi.hoisted(() => vi.fn());

vi.mock("stripe", () => ({
  default: class {
    customers = { create: createCustomer };
  },
}));
vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: findCustomer }) }),
    insert: () => ({ values: saveCustomer }),
  },
}));
vi.mock("@better-auth/drizzle-adapter/relations-v2", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return {
    drizzleAdapter: () =>
      memoryAdapter({ user: [], account: [], session: [], verification: [] }),
  };
});

const origin = "http://localhost:3000";
vi.stubEnv("BETTER_AUTH_URL", origin);
vi.stubEnv("BETTER_AUTH_SECRET", crypto.randomUUID());
vi.stubEnv("GOOGLE_CLIENT_ID", "test-client");
vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-secret");
afterAll(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.clearAllMocks();
});

const { auth } = await import("./auth");

it("Google だけをログインプロバイダーとして有効にする", async () => {
  const { socialProviders } = await auth.$context;
  expect(socialProviders.map((provider) => provider.id)).toEqual(["google"]);
});

it("Google での新規登録時に Stripe Customer を作成してユーザー ID と紐づける", async () => {
  findCustomer.mockResolvedValueOnce([]);
  createCustomer.mockResolvedValueOnce({ id: "cus_new" });
  const { internalAdapter } = await auth.$context;
  const { user } = await internalAdapter.createOAuthUser(
    { name: "田中 花子", email: "hanako@example.com", emailVerified: true },
    { providerId: "google", accountId: "google-1" }
  );

  expect(createCustomer).toHaveBeenCalledWith(
    { name: user.name, email: user.email, metadata: { userId: user.id } },
    { idempotencyKey: `create-customer:${user.id}` }
  );
  expect(saveCustomer).toHaveBeenCalledWith({
    userId: user.id,
    customerId: "cus_new",
  });
  await internalAdapter.createSession(user.id);
  expect(createCustomer).toHaveBeenCalledTimes(1);
});

it("紐づけ済みのユーザーには再実行しても Customer を追加しない", async () => {
  findCustomer.mockResolvedValueOnce([{ customerId: "cus_existing" }]);
  await createStripeCustomer({
    id: "existing",
    name: "既存ユーザー",
    email: "existing@example.com",
  });
  expect(createCustomer).not.toHaveBeenCalled();
  expect(saveCustomer).not.toHaveBeenCalled();
});

it("Stripe が失敗しても登録を完了し、不正な Customer ID を保存しない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    findCustomer.mockResolvedValueOnce([]);
    createCustomer.mockRejectedValueOnce(new Error("通信エラー"));
    const { internalAdapter } = await auth.$context;
    const { user } = await internalAdapter.createOAuthUser(
      { name: "テスト", email: "retry@example.com", emailVerified: true },
      { providerId: "google", accountId: "google-2" }
    );
    expect(log).toHaveBeenCalledWith(
      expect.stringContaining("Stripe Customer"),
      expect.objectContaining({ userId: user.id })
    );
    expect(saveCustomer).not.toHaveBeenCalled();
  } finally {
    log.mockRestore();
  }
});

it.each([
  ["sign-in/email", "EMAIL_PASSWORD_DISABLED"],
  ["sign-up/email", "EMAIL_PASSWORD_SIGN_UP_DISABLED"],
])("パスワード認証の %s を拒否する", async (path, code) => {
  const response = await auth.handler(
    new Request(`${origin}/api/auth/${path}`, {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({
        name: "Test",
        email: "user@example.com",
        password: "test-only-password",
      }),
    })
  );
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ code });
});
