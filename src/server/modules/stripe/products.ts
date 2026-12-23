import type Stripe from "stripe";
import { getStripe, isInvalidRequest } from "./client";

export type Product = Stripe.Product;

export function isOwnProduct(
  product: Product,
  sellerId: string | undefined,
  customerId: string | undefined
) {
  return (
    !!customerId &&
    (sellerId === customerId ||
      product.metadata?.sellerCustomerId === customerId)
  );
}

export async function listActiveProducts(options: {
  limit: number;
  after?: string;
  before?: string;
}) {
  const { limit, after, before } = options;
  try {
    return await getStripe().products.list({
      active: true,
      limit,
      expand: ["data.default_price"],
      ...(after && { starting_after: after }),
      ...(before && { ending_before: before }),
    });
  } catch (error) {
    if (
      (after || before) &&
      isInvalidRequest(error) &&
      (error.code === "resource_missing" ||
        error.param === "starting_after" ||
        error.param === "ending_before")
    ) {
      return null;
    }
    throw error;
  }
}

export async function listProductsByIds(ids: string[], limit: number) {
  if (!ids.length) return [];
  const { data } = await getStripe().products.list({
    ids,
    limit,
    expand: ["data.default_price"],
  });
  return data;
}

export function createProduct(input: {
  productId: string;
  customerId: string;
  title: string;
  description: string;
  price: number;
}) {
  return getStripe().products.create({
    id: input.productId,
    name: input.title,
    description: input.description,
    default_price_data: { currency: "jpy", unit_amount: input.price },
    metadata: { sellerCustomerId: input.customerId },
    expand: ["default_price"],
  });
}

export function setProductActive(productId: string, active: boolean) {
  return getStripe().products.update(productId, { active });
}
