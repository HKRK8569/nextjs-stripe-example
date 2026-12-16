import type Stripe from "stripe";
import type { JpyPrice } from "./schemas";

export type ProductPage = {
  items: ProductWithPrice[];
  previous?: string;
  next?: string;
};

export type ProductWithPrice = {
  product: Stripe.Product;
  price: JpyPrice | { error: "missing" | "currency" | "unavailable" };
};
