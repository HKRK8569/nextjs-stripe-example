import { pgTable, text } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const stripeCustomer = pgTable("stripe_customer", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  customerId: text("customer_id").notNull().unique(),
});
