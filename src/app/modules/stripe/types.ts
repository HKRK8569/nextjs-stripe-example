import type Stripe from "stripe";

export type ProductPage = {
  items: ProductWithPrice[];
  previous?: string;
  next?: string;
};

export type ProductWithPrice = {
  product: Stripe.Product;
  price: {
    id: string;
    price: number;
  };
};
