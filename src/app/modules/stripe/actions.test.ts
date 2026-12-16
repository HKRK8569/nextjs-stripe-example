import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  StripeInvalidRequestError: class extends Error {},
  productsCreate: vi.fn(),
  productsUpdate: vi.fn(),
  productsList: vi.fn(),
  pricesRetrieve: vi.fn(),
  paymentIntentsCreate: vi.fn(),
  customerSessionsCreate: vi.fn(),
  redirect: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("stripe", () => ({
  default: class {
    static errors = {
      StripeInvalidRequestError: mocks.StripeInvalidRequestError,
    };
    products = {
      create: mocks.productsCreate,
      update: mocks.productsUpdate,
      list: mocks.productsList,
    };
    prices = {
      retrieve: mocks.pricesRetrieve,
    };
    paymentIntents = {
      create: mocks.paymentIntentsCreate,
    };
    customerSessions = {
      create: mocks.customerSessionsCreate,
    };
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

import {
  archiveProduct,
  createPaymentIntent,
  createProduct,
  getProductList,
} from "./actions";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("STRIPE_CUSTOMER_ID", "cus_test123");
});

const price = {
  id: "price_test",
  active: true,
  type: "one_time",
  currency: "jpy",
  unit_amount: 50,
};

describe("createProduct", () => {
  it("50円で出品でき、商品名の前後の空白を取り除く", async () => {
    const formData = new FormData();
    formData.set("name", "　テスト商品 ");
    formData.set("amount", "50");

    await createProduct(formData);

    expect(mocks.productsCreate).toHaveBeenCalledWith({
      name: "テスト商品",
      default_price_data: { unit_amount: 50, currency: "jpy" },
    });
    expect(mocks.redirect).toHaveBeenCalledWith("/list");
  });

  it.each([
    ["", "50"],
    [" 　\t", "50"],
    ["商品", ""],
    ["商品", "-1"],
    ["商品", "49"],
    ["商品", "50.5"],
    ["商品", "abc"],
    ["商品", "9007199254740992"],
  ])("商品名 %j、金額 %j では出品しない", async (name, amount) => {
    const formData = new FormData();
    formData.set("name", name);
    formData.set("amount", amount);

    await createProduct(formData);

    expect(mocks.productsCreate).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("金額にファイルが送信されても出品しない", async () => {
    const formData = new FormData();
    formData.set("name", "商品");
    formData.set("amount", new File(["500"], "price.txt"));

    await createProduct(formData);

    expect(mocks.productsCreate).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("フォームの値からdefault_price付きで商品を作成し、/listへリダイレクトする", async () => {
    mocks.productsCreate.mockResolvedValue({ id: "prod_test" });
    const formData = new FormData();
    formData.set("name", "テスト商品");
    formData.set("amount", "500");

    await createProduct(formData);

    expect(mocks.productsCreate).toHaveBeenCalledWith({
      name: "テスト商品",
      default_price_data: {
        unit_amount: 500,
        currency: "jpy",
      },
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/list");
    expect(mocks.redirect).toHaveBeenCalledWith("/list");
  });
});

describe("archiveProduct", () => {
  it("商品をアーカイブ（active: false）し、/listへリダイレクトする", async () => {
    mocks.productsUpdate.mockResolvedValue({});
    const formData = new FormData();
    formData.set("id", "prod_test");

    await archiveProduct(formData);

    expect(mocks.productsUpdate).toHaveBeenCalledWith("prod_test", {
      active: false,
    });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/list");
    expect(mocks.redirect).toHaveBeenCalledWith("/list");
  });
});

describe("getProductList", () => {
  it("default_priceが展開された商品を価格付きで返す", async () => {
    const product = {
      id: "prod_test",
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
        product,
        price: { id: "price_test", amount: 100 },
      },
    ]);
  });

  it("default_priceがない商品は価格未設定として返す", async () => {
    const product = { id: "prod_test", default_price: null };
    mocks.productsList.mockResolvedValue({ data: [product], has_more: false });

    const result = await getProductList();

    expect(result.items).toEqual([
      {
        product,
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

describe("createPaymentIntent", () => {
  it("50円でPaymentIntentとCustomerSessionを作成し、両方のclient_secretを返す", async () => {
    mocks.pricesRetrieve.mockResolvedValue(price);
    mocks.paymentIntentsCreate.mockResolvedValue({
      client_secret: "pi_secret",
    });
    mocks.customerSessionsCreate.mockResolvedValue({
      client_secret: "cuss_secret",
    });

    const result = await createPaymentIntent("price_test");

    expect(mocks.paymentIntentsCreate).toHaveBeenCalledWith({
      amount: 50,
      currency: "jpy",
      customer: "cus_test123",
    });
    expect(mocks.customerSessionsCreate).toHaveBeenCalledWith(
      expect.objectContaining({ customer: "cus_test123" })
    );
    expect(result).toEqual({
      clientSecret: "pi_secret",
      customerSessionClientSecret: "cuss_secret",
    });
  });

  it("STRIPE_CUSTOMER_IDが未設定の場合はundefinedを返す", async () => {
    vi.stubEnv("STRIPE_CUSTOMER_ID", "");

    const result = await createPaymentIntent("price_test");

    expect(result).toBeUndefined();
    expect(mocks.paymentIntentsCreate).not.toHaveBeenCalled();
  });

  it.each([
    { active: false },
    { type: "recurring" },
    { unit_amount: "500" },
    { currency: "usd", unit_amount: 1000 },
    { currency: "eur", unit_amount: 500 },
    { currency: undefined, unit_amount: 500 },
    { currency: "jpy", unit_amount: 49 },
    { currency: "jpy", unit_amount: 50.5 },
    { currency: "jpy", unit_amount: null },
    { currency: "jpy", unit_amount: Number.MAX_SAFE_INTEGER + 1 },
  ])("決済対象外の価格 %j では決済を作成しない", async (invalid) => {
    mocks.pricesRetrieve.mockResolvedValue({ ...price, ...invalid });

    const result = await createPaymentIntent("price_test");

    expect(result).toBeUndefined();
    expect(mocks.paymentIntentsCreate).not.toHaveBeenCalled();
    expect(mocks.customerSessionsCreate).not.toHaveBeenCalled();
  });

  it("PaymentIntentのclient_secretが取得できない場合はundefinedを返す", async () => {
    mocks.pricesRetrieve.mockResolvedValue(price);
    mocks.paymentIntentsCreate.mockResolvedValue({ client_secret: null });

    const result = await createPaymentIntent("price_test");

    expect(result).toBeUndefined();
    expect(mocks.customerSessionsCreate).not.toHaveBeenCalled();
  });
});
