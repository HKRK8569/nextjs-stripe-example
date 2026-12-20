import { listActiveProducts } from "@/server/modules/stripe/products";
import { getJpyPrice } from "@/server/modules/stripe/schemas";
import type { ProductQuery } from "./schema";

const pageSize = 10;

type ProductPage = {
  items: {
    product: { id: string; name: string };
    price: ReturnType<typeof getJpyPrice>;
  }[];
  previous?: string;
  next?: string;
};

export async function getProductList({
  after,
  before,
}: ProductQuery = {}): Promise<ProductPage> {
  const forward = typeof after === "string" && !!after && !before;
  const backward = typeof before === "string" && !!before && !after;
  const result = await listActiveProducts({
    limit: pageSize,
    after: forward ? after : undefined,
    before: backward ? before : undefined,
  });

  // カーソルが無効、または移動先が空になった場合は先頭に戻す。
  if (!result || ((forward || backward) && !result.data.length)) {
    return getProductList();
  }

  const { data, has_more } = result;
  const items = data.map((product) => ({
    product: { id: product.id, name: product.name },
    price: getJpyPrice(product.default_price),
  }));

  // has_more はリクエストで指定した方向に続きがあるかを表す。
  return {
    items,
    previous: forward || (backward && has_more) ? data[0]?.id : undefined,
    next: backward || has_more ? data.at(-1)?.id : undefined,
  };
}
