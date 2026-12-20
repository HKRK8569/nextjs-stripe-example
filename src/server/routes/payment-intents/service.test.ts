import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  StripeInvalidRequestError: class extends Error {},
  pricesRetrieve: vi.fn(),
  paymentIntentsCreate: vi.fn(),
  customerSessionsCreate: vi.fn(),
}));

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

import { createPaymentIntent } from "./service";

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

describe("createPaymentIntent", () => {
  const purchasablePrice = { ...price, product: { active: true } };

  it("50円でPaymentIntentとCustomerSessionを作成し、両方のclient_secretを返す", async () => {
    mocks.pricesRetrieve.mockResolvedValue(purchasablePrice);
    mocks.paymentIntentsCreate.mockResolvedValue({
      client_secret: "pi_secret",
    });
    mocks.customerSessionsCreate.mockResolvedValue({
      client_secret: "cuss_secret",
    });

    const result = await createPaymentIntent("price_test");

    expect(mocks.pricesRetrieve).toHaveBeenCalledWith("price_test", {
      expand: ["product"],
    });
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

  it("STRIPE_CUSTOMER_IDの設定漏れはサーバーエラーにする", async () => {
    vi.stubEnv("STRIPE_CUSTOMER_ID", "");
    await expect(createPaymentIntent("price_test")).rejects.toThrow(
      "STRIPE_CUSTOMER_ID"
    );
    expect(mocks.paymentIntentsCreate).not.toHaveBeenCalled();
  });

  it("存在しない価格IDは決済対象外として扱う", async () => {
    mocks.pricesRetrieve.mockRejectedValueOnce(
      Object.assign(new mocks.StripeInvalidRequestError(), {
        code: "resource_missing",
      })
    );
    expect(await createPaymentIntent("price_gone")).toBeUndefined();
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

    const result = await createPaymentIntent("price_test");

    expect(result).toBeUndefined();
    expect(mocks.paymentIntentsCreate).not.toHaveBeenCalled();
    expect(mocks.customerSessionsCreate).not.toHaveBeenCalled();
  });

  it("PaymentIntentのclient_secretがない場合はサーバーエラーにする", async () => {
    mocks.pricesRetrieve.mockResolvedValue(purchasablePrice);
    mocks.paymentIntentsCreate.mockResolvedValue({ client_secret: null });

    await expect(createPaymentIntent("price_test")).rejects.toThrow(
      "Missing PaymentIntent client secret"
    );
    expect(mocks.customerSessionsCreate).not.toHaveBeenCalled();
  });
});
