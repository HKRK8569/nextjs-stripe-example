import type Stripe from "stripe";
import type { JpyPrice } from "./schemas";

export type ProductPage = {
  items: ProductWithPrice[];
  previous?: string;
  next?: string;
};

export type ProductWithPrice = {
  product: Pick<Stripe.Product, "id" | "name">;
  price: JpyPrice | { error: "missing" | "currency" | "unavailable" };
};
