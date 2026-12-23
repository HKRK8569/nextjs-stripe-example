import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";
import {
  createCustomerSession,
  getPaymentResult,
  getPriceWithProduct,
  resumePayment,
  startPayment,
} from "./payments";

const stripe = vi.hoisted(() => ({
  prices: { retrieve: vi.fn() },
  paymentIntents: { create: vi.fn(), retrieve: vi.fn() },
  customerSessions: { create: vi.fn() },
}));
vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  getStripe: () => stripe,
}));

const attempt = {
  customerId: "cus_test",
  amount: 1200,
  productId: "prod_test",
  productName: "カップ",
  attemptId: "ba967405-b2d2-48ed-b06a-cd4cf7ac2368",
};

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

it("存在しない決済はnullで返し、通信エラーは伝播する", async () => {
  const missing = new Stripe.errors.StripeInvalidRequestError({
    code: "resource_missing",
  });
  const failure = new Error("通信エラー");
  stripe.paymentIntents.retrieve
    .mockRejectedValueOnce(missing)
    .mockRejectedValueOnce(failure);
  expect(await getPaymentResult("pi_missing", "cus_test")).toBeNull();
  await expect(getPaymentResult("pi_test", "cus_test")).rejects.toBe(failure);
});

it("指定した顧客の円建て決済と保存済みカード用セッションを作成する", async () => {
  stripe.paymentIntents.create.mockResolvedValue({
    id: "pi_test",
    client_secret: "pi_secret",
  });
  stripe.customerSessions.create.mockResolvedValue({
    client_secret: "cs_secret",
  });

  expect(await createCustomerSession("cus_test")).toEqual({
    customerSessionClientSecret: "cs_secret",
  });
  expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  const result = await startPayment(attempt);

  expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
    {
      amount: 1200,
      currency: "jpy",
      customer: "cus_test",
      metadata: {
        productId: "prod_test",
        productName: "カップ",
        attemptId: attempt.attemptId,
      },
    },
    {
      idempotencyKey: `purchase:cus_test:${attempt.attemptId}`,
      maxNetworkRetries: 2,
    }
  );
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
    paymentIntentId: "pi_test",
  });
});

it("PaymentIntentのclient_secretがなければCustomerSessionを作成しない", async () => {
  stripe.paymentIntents.create.mockResolvedValue({ client_secret: null });
  await expect(startPayment(attempt)).rejects.toThrow(
    "Missing PaymentIntent client secret"
  );
  expect(stripe.customerSessions.create).not.toHaveBeenCalled();
});

it("通信障害時の再送では同じキーを使い、別の試行ではキーを変える", async () => {
  stripe.paymentIntents.create
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValue({ id: "pi_test", client_secret: "secret" });
  await expect(startPayment(attempt)).rejects.toThrow("timeout");
  await startPayment(attempt);
  await startPayment({ ...attempt, attemptId: crypto.randomUUID() });
  const keys = stripe.paymentIntents.create.mock.calls.map(
    ([, options]) => options.idempotencyKey
  );
  expect(keys[0]).toBe(keys[1]);
  expect(keys[2]).not.toBe(keys[0]);
});

it.each([
  { status: "succeeded" },
  { status: "processing" },
  { status: "canceled" },
  { customer: "cus_other" },
  { amount: 500 },
  { last_payment_error: { code: "card_declined" } },
  { metadata: { ...attempt, attemptId: "other" } },
  { metadata: { ...attempt, productId: "prod_other" } },
])("別の試行や支払い開始後のIntentの秘密情報を返さない %j", async (changes) => {
  stripe.paymentIntents.retrieve.mockResolvedValue({
    id: "pi_test",
    client_secret: "sensitive",
    status: "requires_payment_method",
    customer: "cus_test",
    amount: 1200,
    currency: "jpy",
    metadata: attempt,
    ...changes,
  });
  expect(await resumePayment("pi_test", attempt)).toBeUndefined();
});
