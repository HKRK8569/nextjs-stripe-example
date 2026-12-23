import { drizzleAdapter } from "@better-auth/drizzle-adapter/relations-v2";
import { betterAuth } from "better-auth";
import { db } from "@/db";
import * as schema from "@/db/auth-schema";
import { createStripeCustomer } from "./stripe-customer";

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;

export const auth = betterAuth({
  emailAndPassword: { enabled: false },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
    schemaName: "auth",
    transaction: true,
  }),
  databaseHooks: {
    user: {
      create: { after: createStripeCustomer },
    },
  },
  socialProviders: {
    google:
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        ? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET }
        : undefined,
  },
});
