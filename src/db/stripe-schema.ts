import {
  bytea,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

export const stripeCustomer = pgTable("stripe_customer", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  customerId: text("customer_id").notNull().unique(),
});

export const purchase = pgTable(
  "purchase",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    customerId: text("customer_id")
      .notNull()
      .references(() => stripeCustomer.customerId),
    productId: text("product_id").notNull(),
    paymentIntentId: text("payment_intent_id").unique(),
    amount: integer("amount").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    purchasedAt: timestamp("purchased_at", { withTimezone: true }),
  },
  (table) => [unique().on(table.customerId, table.productId)]
);

export const listing = pgTable(
  "listing",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    customerId: text("customer_id")
      .notNull()
      .references(() => stripeCustomer.customerId),
    productId: text("product_id").notNull().unique(),
    thumbnail: bytea("thumbnail").notNull(),
  },
  (table) => [index("listing_customer_id_idx").on(table.customerId, table.id)]
);
