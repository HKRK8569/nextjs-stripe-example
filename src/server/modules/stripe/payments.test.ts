import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";
import { getPriceWithProduct, startPayment } from "./payments";

const stripe = vi.hoisted(() => ({
  prices: { retrieve: vi.fn() },
  paymentIntents: { create: vi.fn() },
  customerSessions: { create: vi.fn() },
}));
vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  getStripe: () => stripe,
}));

beforeEach(() => {
  vi.resetAllMocks();
});

it("存在しない価格はnullで返し、通信エラーは伝播する", async () => {
  const missing = new Stripe.errors.StripeInvalidRequestError({
    code: "resource_missing",
  });
  const failure = new Error("通信エラー");
  stripe.prices.retrieve
    .mockRejectedValueOnce(missing)
    .mockRejectedValueOnce(failure);
  expect(await getPriceWithProduct("price_missing")).toBeNull();
  await expect(getPriceWithProduct("price_test")).rejects.toBe(failure);
});

it("指定した顧客の円建て決済と保存済みカード用セッションを作成する", async () => {
  stripe.paymentIntents.create.mockResolvedValue({
    client_secret: "pi_secret",
  });
  stripe.customerSessions.create.mockResolvedValue({
    client_secret: "cs_secret",
  });

  const result = await startPayment("cus_test", 1200);

  expect(stripe.paymentIntents.create).toHaveBeenCalledWith({
    amount: 1200,
    currency: "jpy",
    customer: "cus_test",
  });
  expect(stripe.customerSessions.create).toHaveBeenCalledWith({
    customer: "cus_test",
    components: {
      payment_element: {
        enabled: true,
        features: {
          payment_method_redisplay: "enabled",
          payment_method_save: "enabled",
          payment_method_remove: "enabled",
          payment_method_save_usage: "off_session",
        },
      },
    },
  });
  expect(result).toEqual({
    clientSecret: "pi_secret",
    customerSessionClientSecret: "cs_secret",
  });
});

it("PaymentIntentのclient_secretがなければCustomerSessionを作成しない", async () => {
  stripe.paymentIntents.create.mockResolvedValue({ client_secret: null });
  await expect(startPayment("cus_test", 500)).rejects.toThrow(
    "Missing PaymentIntent client secret"
  );
  expect(stripe.customerSessions.create).not.toHaveBeenCalled();
});
