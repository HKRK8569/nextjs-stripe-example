import { productThumbnailUrl } from "@/server/modules/product-thumbnail";
import {
  isOwnProduct,
  listActiveProducts,
} from "@/server/modules/stripe/products";
import { getJpyPrice } from "@/server/modules/stripe/schemas";
import { getListingPreviews } from "@/server/repositories/listings";
import {
  getPurchaseStatuses,
  type PurchaseStatus,
} from "@/server/repositories/purchases";

const pageSize = 10;

type ProductQuery = {
  after?: string | string[];
  before?: string | string[];
};

type ProductPage = {
  items: {
    product: { id: string; name: string; description: string | null };
    thumbnailUrl: string | null;
    isOwn: boolean;
    purchaseStatus: PurchaseStatus | null;
    price: ReturnType<typeof getJpyPrice>;
  }[];
  previous?: string;
  next?: string;
};

export async function getProductList(
  { after, before }: ProductQuery = {},
  customerId?: string
): Promise<ProductPage> {
  const forward = typeof after === "string" && !!after && !before;
  const backward = typeof before === "string" && !!before && !after;
  const result = await listActiveProducts({
    limit: pageSize,
    after: forward ? after : undefined,
    before: backward ? before : undefined,
  });

  // カーソルが無効、または移動先が空になった場合は先頭に戻す。
  if (!result || ((forward || backward) && !result.data.length)) {
    return getProductList({}, customerId);
  }

  const { data, has_more } = result;
  if (!data.length) return { items: [] };
  const productIds = data.map((product) => product.id);
  const [listings, purchases] = await Promise.all([
    getListingPreviews(productIds),
    customerId ? getPurchaseStatuses(customerId, productIds) : undefined,
  ]);
  const items = await Promise.all(
    data.map(async (product) => {
      const row = listings.get(product.id);
      return {
        product: {
          id: product.id,
          name: product.name,
          description: product.description?.trim() || null,
        },
        price: getJpyPrice(product.default_price),
        thumbnailUrl: await productThumbnailUrl(
          row?.thumbnail,
          product.images?.[0]
        ),
        isOwn: isOwnProduct(product, row?.customerId, customerId),
        purchaseStatus: purchases?.get(product.id) ?? null,
      };
    })
  );

  // has_more はリクエストで指定した方向に続きがあるかを表す。
  return {
    items,
    previous: forward || (backward && has_more) ? data[0]?.id : undefined,
    next: backward || has_more ? data.at(-1)?.id : undefined,
  };
}
