import type Stripe from "stripe";
import type { getJpyPrice } from "@/server/modules/stripe/schemas";

export type ProductPage = {
  items: ProductWithPrice[];
  previous?: string;
  next?: string;
};

export type ProductWithPrice = {
  product: Pick<Stripe.Product, "id" | "name">;
  price: ReturnType<typeof getJpyPrice>;
};
