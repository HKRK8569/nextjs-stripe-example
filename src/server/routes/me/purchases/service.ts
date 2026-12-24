import { productThumbnailUrl } from "@/server/modules/product-thumbnail";
import { listProductsByIds } from "@/server/modules/stripe/products";
import { listCompletedPurchases } from "@/server/repositories/purchases";

const pageSize = 20;

export async function getPurchasedProducts(
  customerId: string,
  before?: number
) {
  const rows = await listCompletedPurchases(customerId, pageSize + 1, before);
  const page = rows.slice(0, pageSize);
  const data = await listProductsByIds(
    page.map((row) => row.productId),
    pageSize
  );
  const products = new Map(data.map((product) => [product.id, product]));

  // Stripeの並び順や現在価格に関係なく、購入記録を基準に返す。
  const items = await Promise.all(
    page.map(async ({ id, productId, amount, purchasedAt, thumbnail }) => {
      const product = products.get(productId);
      return {
        id,
        productId,
        title: product?.name ?? null,
        description: product?.description?.trim() || null,
        thumbnailUrl: await productThumbnailUrl(
          thumbnail,
          product?.images?.[0]
        ),
        amount,
        purchasedAt: purchasedAt.toISOString(),
      };
    })
  );
  return {
    items,
    next: rows.length > pageSize ? page[pageSize - 1].id : null,
  };
}
