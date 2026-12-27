import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  StripeInvalidRequestError: class extends Error {},
  query: vi.fn(),
  pricesRetrieve: vi.fn(),
  paymentIntentsCreate: vi.fn(),
  customerSessionsCreate: vi.fn(),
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

import { createPaymentIntent } from "./payment-intents";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.query.mockImplementation(async (sql: string) => ({
    rows: sql.includes('"listing"') ? [["cus_seller"]] : [[1]],
  }));
});

const price = {
  id: "price_test",
  active: true,
  type: "one_time",
  currency: "jpy",
  unit_amount: 50,
};

describe("createPaymentIntent", () => {
  const purchasablePrice = {
    ...price,
    product: { id: "prod_other", name: "カップ", active: true },
  };

  it("50円の決済を購入者・商品に紐付けてからclient_secretを返す", async () => {
    mocks.pricesRetrieve.mockResolvedValue(purchasablePrice);
    mocks.paymentIntentsCreate.mockResolvedValue({
      id: "pi_test",
      client_secret: "pi_secret",
    });

    const attemptId = crypto.randomUUID();
    const result = await createPaymentIntent(
      "price_test",
      "cus_test123",
      attemptId
    );

    expect(mocks.pricesRetrieve).toHaveBeenCalledWith("price_test", {
      expand: ["product"],
    });
    expect(mocks.paymentIntentsCreate).toHaveBeenCalledWith(
      {
        amount: 50,
        currency: "jpy",
        customer: "cus_test123",
        metadata: { productId: "prod_other", productName: "カップ", attemptId },
      },
      expect.objectContaining({
        idempotencyKey: `purchase:cus_test123:${attemptId}`,
      })
    );
    expect(mocks.query.mock.calls[1][1]).toEqual([
      "cus_test123",
      "prod_other",
      50,
    ]);
    expect(mocks.query.mock.calls[2][1]).toEqual(["pi_test", 1]);
    expect(result).toEqual({
      clientSecret: "pi_secret",
      paymentIntentId: "pi_test",
    });
  });

  it("出品者の情報がStripeにだけ残っている場合も自分の商品は購入できない", async () => {
    mocks.query.mockResolvedValueOnce({ rows: [] });
    mocks.pricesRetrieve.mockResolvedValue({
      ...purchasablePrice,
      product: {
        id: "prod_mine",
        active: true,
        metadata: { sellerCustomerId: "cus_test123" },
      },
    });
    expect(await createPaymentIntent("price_test", "cus_test123")).toBe("own");
    expect(mocks.paymentIntentsCreate).not.toHaveBeenCalled();
    expect(mocks.customerSessionsCreate).not.toHaveBeenCalled();
  });

  it("存在しない価格IDは決済対象外として扱う", async () => {
    mocks.pricesRetrieve.mockRejectedValueOnce(
      Object.assign(new mocks.StripeInvalidRequestError(), {
        code: "resource_missing",
      })
    );
    expect(
      await createPaymentIntent("price_gone", "cus_test123")
    ).toBeUndefined();
    expect(mocks.paymentIntentsCreate).not.toHaveBeenCalled();
  });

  it.each([
    { product: { active: false } },
    { product: { deleted: true } },
    { product: "prod_unexpanded" },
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
    mocks.pricesRetrieve.mockResolvedValue({ ...purchasablePrice, ...invalid });

    const result = await createPaymentIntent("price_test", "cus_test123");

    expect(result).toBeUndefined();
    expect(mocks.paymentIntentsCreate).not.toHaveBeenCalled();
    expect(mocks.customerSessionsCreate).not.toHaveBeenCalled();
  });

  it("PaymentIntent作成に失敗すると仮登録を取り消す", async () => {
    mocks.pricesRetrieve.mockResolvedValue(purchasablePrice);
    mocks.paymentIntentsCreate.mockResolvedValue({ client_secret: null });

    await expect(
      createPaymentIntent("price_test", "cus_test123")
    ).rejects.toThrow("Missing PaymentIntent client secret");
    expect(mocks.query.mock.calls[2][0]).toContain('delete from "purchase"');
    expect(mocks.query.mock.calls[2][1]).toEqual([1]);
    expect(mocks.customerSessionsCreate).not.toHaveBeenCalled();
  });
});
