import { afterAll, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));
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

const { auth } = await import("./auth");

it("Google だけをログインプロバイダーとして有効にする", async () => {
  const { socialProviders } = await auth.$context;
  expect(socialProviders.map((provider) => provider.id)).toEqual(["google"]);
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
