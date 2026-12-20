import { getStripe, isInvalidRequest } from "./client";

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
