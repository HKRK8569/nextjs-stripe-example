import { hc } from "hono/client";
import { headers } from "next/headers";
import { app, type AppType } from "@/server";

// Server Component からも認証・入力検証を含む同じAPIを経由する。
export const serverApi = hc<AppType>("/", {
  fetch: app.request,
  headers: async (): Promise<Record<string, string>> => {
    const cookie = (await headers()).get("cookie");
    return cookie ? { cookie } : {};
  },
}).api;
