import { isInvalidRequest } from "@/server/modules/stripe/client";
import {
  createProduct,
  listProductsByIds,
  type Product,
  setProductActive,
} from "@/server/modules/stripe/products";
import {
  deleteOwnedListing,
  getOwnedListingThumbnail,
  getOwnedProductId,
  insertListing,
  listSellerListings,
} from "@/server/repositories/listings";
import { getCustomerId } from "@/server/repositories/stripe-customers";

const pageSize = 20;

type NewListing = {
  title: string;
  description: string;
  price: number;
  thumbnail: Buffer;
};

function listingItem(id: number, product: Product) {
  const price = product.default_price;
  return {
    id,
    title: product.name,
    description: product.description,
    thumbnailUrl: `/api/me/list/${id}/thumbnail`,
    price: price && typeof price !== "string" ? price.unit_amount : null,
    status: product.active ? ("active" as const) : ("paused" as const),
  };
}

export class SellerListings {
  private constructor(private readonly customerId: string) {}

  static async forUser(userId: string) {
    const customerId = await getCustomerId(userId);
    return customerId ? new SellerListings(customerId) : null;
  }

  async list(before?: number) {
    const rows = await listSellerListings(
      this.customerId,
      pageSize + 1,
      before
    );
    const page = rows.slice(0, pageSize);
    const data = await listProductsByIds(
      page.map((row) => row.productId),
      pageSize
    );
    const products = new Map(data.map((product) => [product.id, product]));
    const items = page.flatMap(({ id, productId }) => {
      const product = products.get(productId);
      return product ? [listingItem(id, product)] : [];
    });
    return {
      items,
      next: rows.length > pageSize ? page[pageSize - 1].id : null,
    };
  }

  async create(input: NewListing) {
    // Stripeから応答が返らなかった場合も所有者を特定できるよう先にIDを登録する。
    const productId = `prod_${crypto.randomUUID().replaceAll("-", "")}`;
    const id = await insertListing({
      customerId: this.customerId,
      productId,
      thumbnail: input.thumbnail,
    });

    try {
      const product = await createProduct({
        productId,
        customerId: this.customerId,
        title: input.title,
        description: input.description,
        price: input.price,
      });
      return listingItem(id, product);
    } catch (error) {
      // 作成を拒否された場合だけ仮登録を取り消す。通信失敗時は成否が不明。
      if (isInvalidRequest(error)) {
        await deleteOwnedListing(this.customerId, id);
      }
      throw error;
    }
  }

  getThumbnail(id: number) {
    return getOwnedListingThumbnail(this.customerId, id);
  }

  async updateStatus(id: number, status: "active" | "paused" | "deleted") {
    const productId = await getOwnedProductId(this.customerId, id);
    if (productId === undefined) return false;

    // 価格付き商品はStripeに残す。非公開にできるまでは管理情報を消さない。
    await setProductActive(productId, status === "active");
    if (status === "deleted") await deleteOwnedListing(this.customerId, id);
    return true;
  }
}
