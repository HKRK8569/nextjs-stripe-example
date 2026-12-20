import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPaymentIntent, getProductList } from "./service";

const listActiveProducts = vi.hoisted(() => vi.fn());
const getPrice = vi.hoisted(() => vi.fn());
const startPayment = vi.hoisted(() => vi.fn());

vi.mock("@/server/modules/stripe/products", () => ({ listActiveProducts }));
vi.mock("@/server/modules/stripe/payments", () => ({ getPrice, startPayment }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("STRIPE_CUSTOMER_ID", "cus_test123");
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
      default_price: { ...price, unit_amount: 100 },
    };
    listActiveProducts.mockResolvedValue({ data: [product], has_more: false });

    const result = await getProductList();

    expect(listActiveProducts).toHaveBeenCalledWith({
      limit: 10,
    });
    expect(result.previous).toBeUndefined();
    expect(result.next).toBeUndefined();
    expect(result.items).toEqual([
      {
        product: { id: product.id, name: product.name },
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
    listActiveProducts.mockResolvedValue({ data: [product], has_more: false });

    const result = await getProductList();

    expect(result.items).toEqual([
      {
        product: { id: product.id, name: product.name },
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
    listActiveProducts
      .mockResolvedValueOnce({ data: firstTen, has_more: true })
      .mockResolvedValueOnce({ data: products.slice(10), has_more: false })
      .mockResolvedValueOnce({ data: firstTen, has_more: false });

    const first = await getProductList();
    expect(first.previous).toBeUndefined();
    expect(first.next).toBe("prod_10");

    const last = await getProductList({ after: first.next });
    expect(listActiveProducts).toHaveBeenLastCalledWith({
      limit: 10,
      after: "prod_10",
    });
    expect(last.items[0].product.id).toBe("prod_11");
    expect(last.next).toBeUndefined();
    expect(last.previous).toBe("prod_11");

    const back = await getProductList({ before: last.previous });
    expect(listActiveProducts).toHaveBeenLastCalledWith({
      limit: 10,
      before: "prod_11",
    });
    expect(back).toEqual(first);
  });

  it.each([{ after: "prod_10" }, { before: "prod_21" }])(
    "途中のページでは前後に移動できる %j",
    async (query) => {
      listActiveProducts.mockResolvedValueOnce({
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
    listActiveProducts
      .mockResolvedValueOnce({ data: [], has_more: false })
      .mockResolvedValueOnce({ data: [{ id: "prod_1" }], has_more: false });

    const page = await getProductList({ after: "prod_10" });
    expect(page.items[0].product.id).toBe("prod_1");
    expect(page.previous).toBeUndefined();
    expect(page.next).toBeUndefined();
  });

  it("URL内の商品IDが存在しないときは先頭を再取得する", async () => {
    listActiveProducts
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ data: [{ id: "prod_1" }], has_more: false });

    const page = await getProductList({ before: "prod_missing" });
    expect(page.items[0].product.id).toBe("prod_1");
    expect(listActiveProducts).toHaveBeenLastCalledWith({
      limit: 10,
    });
  });

  it.each([{ after: ["a", "b"] }, { before: "a", after: "b" }])(
    "不正なクエリは先頭ページとして扱う %j",
    async (query) => {
      listActiveProducts.mockResolvedValueOnce({ data: [], has_more: false });
      const page = await getProductList(query);
      expect(listActiveProducts).toHaveBeenCalledWith({
        limit: 10,
      });
      expect(page.items).toEqual([]);
    }
  );
});

describe("createPaymentIntent", () => {
  it("取得した金額とデモ顧客を決済処理に渡す", async () => {
    getPrice.mockResolvedValue(price);
    await createPaymentIntent("price_test");
    expect(getPrice).toHaveBeenCalledWith("price_test");
    expect(startPayment).toHaveBeenCalledWith("cus_test123", 50);
  });

  it("STRIPE_CUSTOMER_IDの設定漏れはサーバーエラーにする", async () => {
    vi.stubEnv("STRIPE_CUSTOMER_ID", "");
    await expect(createPaymentIntent("price_test")).rejects.toThrow(
      "STRIPE_CUSTOMER_ID"
    );
    expect(startPayment).not.toHaveBeenCalled();
  });

  it.each([null, { ...price, active: false }])(
    "価格が存在しないか無効な場合は決済を開始しない %j",
    async (input) => {
      getPrice.mockResolvedValue(input);
      expect(await createPaymentIntent("price_test")).toBeUndefined();
      expect(startPayment).not.toHaveBeenCalled();
    }
  );
});
