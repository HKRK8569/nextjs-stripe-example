import { createMiddleware } from "hono/factory";

export const requireAuth = createMiddleware<{ Variables: { userId: string } }>(
  async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    const origin = c.req.header("Origin");
    if (
      c.req.method !== "GET" &&
      origin &&
      origin !== new URL(process.env.BETTER_AUTH_URL || c.req.url).origin
    ) {
      return c.json({ error: "送信元が不正です。" }, 403);
    }

    // 公開APIでは認証やDBを初期化しない。
    const { auth } = await import("@/lib/auth");
    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ error: "ログインしてください。" }, 401);

    c.set("userId", session.user.id);
    await next();
  }
);
