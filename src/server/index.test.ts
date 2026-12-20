import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/[[...route]]/route";
import { api } from "@/lib/api-client";
import { app } from "./index";

const stripe = vi.hoisted(() => ({
  products: { list: vi.fn() },
  prices: { retrieve: vi.fn() },
  paymentIntents: { create: vi.fn() },
  customerSessions: { create: vi.fn() },
}));

vi.mock("stripe", () => ({
  default: class {
    products = stripe.products;
    prices = stripe.prices;
    paymentIntents = stripe.paymentIntents;
    customerSessions = stripe.customerSessions;
  },
}));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("STRIPE_CUSTOMER_ID", "cus_demo");
});

it("GET /api/products はページ移動を反映し、Stripeの内部情報を返さない", async () => {
  stripe.products.list.mockResolvedValue({
    data: [
      {
        id: "prod_11",
        name: "マグカップ",
        metadata: { private: "internal" },
        default_price: null,
      },
    ],
    has_more: false,
  });

  const res = await GET(
    new Request("http://localhost/api/products?after=prod_10")
  );
  expect(res.status).toBe(200);
  expect(stripe.products.list).toHaveBeenCalledWith(
    expect.objectContaining({ starting_after: "prod_10" })
  );
  expect(await res.json()).toEqual({
    items: [
      {
        product: { id: "prod_11", name: "マグカップ" },
        price: { error: "missing" },
      },
    ],
    previous: "prod_11",
  });
});

it("決済画面のRPCクライアントで価格IDを送信し、決済情報を取得できる", async () => {
  stripe.prices.retrieve.mockResolvedValue({
    id: "price_test",
    product: { active: true },
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 100,
  });
  stripe.paymentIntents.create.mockResolvedValue({ client_secret: "pi_test" });
  stripe.customerSessions.create.mockResolvedValue({
    client_secret: "cs_test",
  });

  const response = await api["payment-intents"].$post(
    { json: { priceId: "price_test" } },
    { fetch: app.request }
  );
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(stripe.paymentIntents.create).toHaveBeenCalledWith({
    amount: 100,
    currency: "jpy",
    customer: "cus_demo",
  });
  expect(await response.json()).toEqual({
    clientSecret: "pi_test",
    customerSessionClientSecret: "cs_test",
  });
});

it.each([
  "{",
  "{}",
  JSON.stringify({ priceId: "" }),
  JSON.stringify({ priceId: "invalid" }),
  JSON.stringify({ priceId: "price_test", amount: 1 }),
  JSON.stringify({ priceId: "price_test", customer: "cus_other" }),
])(
  "不正な決済リクエスト %s はStripeへの問い合わせ前に拒否する",
  async (body) => {
    const response = await POST(
      new Request("http://localhost/api/payment-intents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      })
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toHaveProperty("error");
    expect(stripe.prices.retrieve).not.toHaveBeenCalled();
  }
);

it("無効な価格では決済を作成しない", async () => {
  stripe.prices.retrieve.mockResolvedValue({
    active: false,
    product: { active: true },
  });
  const response = await api["payment-intents"].$post(
    { json: { priceId: "price_test" } },
    { fetch: app.request }
  );
  expect(response.status).toBe(422);
  expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
});

it("Stripeの例外メッセージをレスポンスに含めない", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    stripe.products.list.mockRejectedValue(new Error("internal details"));
    const response = await app.request("/api/products");
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("internal details");
  } finally {
    log.mockRestore();
  }
});
