import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // PostgreSQL の Node.js 用通信処理を登録する初期化コードがバンドル時に除外されるのを防ぐ。
  serverExternalPackages: ["drizzle-orm"],
};

export default nextConfig;
