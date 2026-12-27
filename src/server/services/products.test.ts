import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  StripeInvalidRequestError: class extends Error {},
  productsList: vi.fn(),
  query: vi.fn(),
}));

vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(mocks.query) };
});

vi.mock("stripe", () => ({
  default: class {
    static errors = {
      StripeInvalidRequestError: mocks.StripeInvalidRequestError,
    };
    products = { list: mocks.productsList };
  },
}));

import { getProductList } from "./products";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockResolvedValue({ rows: [] });
});

const price = {
  id: "price_test",
  active: true,
  type: "one_time",
  currency: "jpy",
  unit_amount: 50,
};

describe("getProductList", () => {
  it("default_priceが展開された商品を価格付きで返す", async () => {
    const product = {
      id: "prod_test",
      name: "テスト商品",
      description: "商品の概要",
      default_price: { ...price, unit_amount: 100 },
    };
    mocks.productsList.mockResolvedValue({ data: [product], has_more: false });

    const result = await getProductList();

    expect(mocks.productsList).toHaveBeenCalledWith({
      active: true,
      limit: 10,
      expand: ["data.default_price"],
    });
    expect(result.previous).toBeUndefined();
    expect(result.next).toBeUndefined();
    expect(result.items).toEqual([
      {
        product: {
          id: product.id,
          name: product.name,
          description: product.description,
        },
        thumbnailUrl: null,
        isOwn: false,
        purchaseStatus: null,
        price: { id: "price_test", amount: 100 },
      },
    ]);
  });

  it("default_priceがない商品は価格未設定として返す", async () => {
    const product = {
      id: "prod_test",
      name: "テスト商品",
      default_price: null,
    };
    mocks.productsList.mockResolvedValue({ data: [product], has_more: false });

    const result = await getProductList();

    expect(result.items).toEqual([
      {
        product: { id: product.id, name: product.name, description: null },
        thumbnailUrl: null,
        isOwn: false,
        purchaseStatus: null,
        price: { error: "missing" },
      },
    ]);
  });

  it("11件目に進み、最後のページから先頭に戻れる", async () => {
    const products = Array.from({ length: 11 }, (_, i) => ({
      id: `prod_${i + 1}`,
      default_price: null,
    }));
    const firstTen = products.slice(0, 10);
    mocks.productsList
      .mockResolvedValueOnce({ data: firstTen, has_more: true })
      .mockResolvedValueOnce({ data: products.slice(10), has_more: false })
      .mockResolvedValueOnce({ data: firstTen, has_more: false });

    const first = await getProductList();
    expect(first.previous).toBeUndefined();
    expect(first.next).toBe("prod_10");

    const last = await getProductList({ after: first.next });
    expect(mocks.productsList).toHaveBeenLastCalledWith({
      active: true,
      limit: 10,
      expand: ["data.default_price"],
      starting_after: "prod_10",
    });
    expect(last.items[0].product.id).toBe("prod_11");
    expect(last.next).toBeUndefined();
    expect(last.previous).toBe("prod_11");

    const back = await getProductList({ before: last.previous });
    expect(mocks.productsList).toHaveBeenLastCalledWith({
      active: true,
      limit: 10,
      expand: ["data.default_price"],
      ending_before: "prod_11",
    });
    expect(back).toEqual(first);
  });

  it.each([{ after: "prod_10" }, { before: "prod_21" }])(
    "途中のページでは前後に移動できる %j",
    async (query) => {
      mocks.productsList.mockResolvedValueOnce({
        data: [{ id: "prod_11" }, { id: "prod_20" }],
        has_more: true,
      });
      expect(await getProductList(query)).toMatchObject({
        previous: "prod_11",
        next: "prod_20",
      });
    }
  );

  it("移動先に商品が残っていないときは先頭を再取得する", async () => {
    mocks.productsList
      .mockResolvedValueOnce({ data: [], has_more: false })
      .mockResolvedValueOnce({ data: [{ id: "prod_1" }], has_more: false });

    const page = await getProductList({ after: "prod_10" });
    expect(page.items[0].product.id).toBe("prod_1");
    expect(page.previous).toBeUndefined();
    expect(page.next).toBeUndefined();
  });

  it("URL内の商品IDが存在しないときは先頭を再取得する", async () => {
    const error = Object.assign(new mocks.StripeInvalidRequestError(), {
      code: "resource_missing",
    });
    mocks.productsList
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce({ data: [{ id: "prod_1" }], has_more: false });

    const page = await getProductList({ before: "prod_missing" });
    expect(page.items[0].product.id).toBe("prod_1");
    expect(mocks.productsList).toHaveBeenLastCalledWith({
      active: true,
      limit: 10,
      expand: ["data.default_price"],
    });
  });

  it("カーソルが無効でも先頭の自分の出品を判定する", async () => {
    const image = "https://example.com/cup.webp";
    mocks.productsList
      .mockResolvedValueOnce({ data: [], has_more: false })
      .mockResolvedValueOnce({
        data: [
          {
            id: "prod_1",
            images: [image],
            metadata: { sellerCustomerId: "cus_me" },
          },
        ],
        has_more: false,
      });
    const page = await getProductList({ after: "prod_10" }, "cus_me");
    expect(page.items[0]).toMatchObject({ isOwn: true, thumbnailUrl: image });
  });

  it("ページ移動に関係のない通信エラーは呼び出し元に返す", async () => {
    const error = new Error("通信エラー");
    mocks.productsList.mockRejectedValueOnce(error);
    await expect(getProductList({ after: "prod_10" })).rejects.toBe(error);
    expect(mocks.productsList).toHaveBeenCalledTimes(1);
  });

  it.each([{ after: ["a", "b"] }, { before: "a", after: "b" }])(
    "不正なクエリは先頭ページとして扱う %j",
    async (query) => {
      mocks.productsList.mockResolvedValueOnce({ data: [], has_more: false });
      const page = await getProductList(query);
      expect(mocks.productsList).toHaveBeenCalledWith({
        active: true,
        limit: 10,
        expand: ["data.default_price"],
      });
      expect(page.items).toEqual([]);
    }
  );
});
