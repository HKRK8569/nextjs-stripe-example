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
import type { ProductQuery } from "./schema";

const pageSize = 10;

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

// 公開中の商品だけに小さな画像を添付し、出品者用の画像APIは非公開のままにする。
async function previewUrl(thumbnail: Buffer) {
  const { default: sharp } = await import("sharp");
  try {
    const preview = await sharp(thumbnail)
      .resize(480, 360, { withoutEnlargement: true })
      .webp()
      .toBuffer();
    return `data:image/webp;base64,${preview.toString("base64")}`;
  } catch {
    // 画像が破損していても他の商品を表示できるようにする。
    return null;
  }
}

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
      const image = product.images?.[0];
      const preview = row ? await previewUrl(row.thumbnail) : null;
      return {
        product: {
          id: product.id,
          name: product.name,
          description: product.description?.trim() || null,
        },
        price: getJpyPrice(product.default_price),
        thumbnailUrl: preview ?? (image?.startsWith("https://") ? image : null),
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
