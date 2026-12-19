import { createPool, drizzle, type Pool } from "drizzle-orm/postgres";
import { authRelations } from "./auth-schema";
import { databaseUrl } from "./url";

// 開発時のホットリロードで接続プールが増えないようにする。
const globalForDb = globalThis as typeof globalThis & {
  postgresPool?: Pool;
};

const client = globalForDb.postgresPool ?? createPool({ url: databaseUrl });
if (process.env.NODE_ENV === "development") {
  globalForDb.postgresPool = client;
}

export const db = drizzle({ client, relations: authRelations });
