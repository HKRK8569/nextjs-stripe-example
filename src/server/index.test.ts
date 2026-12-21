import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/[[...route]]/route";
import { api } from "@/lib/api-client";
import { app } from "./index";

const { session, query } = vi.hoisted(() => ({
  session: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: session } } }));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(query) };
});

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
  session.mockResolvedValue({ user: { id: "user_buyer" } });
  query.mockResolvedValueOnce({ rows: [["cus_buyer"]] });
  query.mockResolvedValue({ rows: [] });
});

it("GET /api/products はページ移動を反映し、Stripeの内部情報を返さない", async () => {
  stripe.products.list.mockResolvedValue({
    data: [
      {
        id: "prod_11",
        name: "マグカップ",
        description: "手作りの陶器製マグカップ",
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
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(stripe.products.list).toHaveBeenCalledWith(
    expect.objectContaining({ starting_after: "prod_10" })
  );
  expect(await res.json()).toEqual({
    viewer: "buyer",
    items: [
      {
        product: {
          id: "prod_11",
          name: "マグカップ",
          description: "手作りの陶器製マグカップ",
        },
        thumbnailUrl: null,
        isOwn: false,
        price: { error: "missing" },
      },
    ],
    previous: "prod_11",
  });
});

const requestPayment = () =>
  api["payment-intents"].$post(
    { json: { priceId: "price_test" } },
    { fetch: app.request }
  );

it("未ログインの購入は拒否する", async () => {
  session.mockResolvedValue(null);
  expect((await requestPayment()).status).toBe(401);
  expect(query).not.toHaveBeenCalled();
  expect(stripe.prices.retrieve).not.toHaveBeenCalled();
});

it("購入者の顧客情報がなければ決済できない", async () => {
  query.mockReset().mockResolvedValue({ rows: [] });
  expect((await requestPayment()).status).toBe(409);
  expect(stripe.prices.retrieve).not.toHaveBeenCalled();
});

it("自分の商品の価格IDを直接送っても決済を作成しない", async () => {
  query.mockResolvedValueOnce({ rows: [["cus_buyer"]] });
  stripe.prices.retrieve.mockResolvedValue({
    id: "price_test",
    product: { id: "prod_mine", active: true },
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 500,
  });
  const response = await requestPayment();
  expect(response.status).toBe(403);
  expect(query.mock.calls[0][1]).toEqual(["user_buyer"]);
  expect(query.mock.calls[1][1]).toEqual(["prod_mine"]);
  expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  expect(stripe.customerSessions.create).not.toHaveBeenCalled();
});

it("他の出品者の商品はログイン中の購入者の顧客IDで決済する", async () => {
  query.mockResolvedValueOnce({ rows: [["cus_other"]] });
  stripe.prices.retrieve.mockResolvedValue({
    id: "price_test",
    product: { id: "prod_other", active: true },
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 100,
  });
  stripe.paymentIntents.create.mockResolvedValue({ client_secret: "pi_test" });
  stripe.customerSessions.create.mockResolvedValue({
    client_secret: "cs_test",
  });

  const response = await requestPayment();
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(stripe.paymentIntents.create).toHaveBeenCalledWith({
    amount: 100,
    currency: "jpy",
    customer: "cus_buyer",
  });
  expect(stripe.customerSessions.create).toHaveBeenCalledWith(
    expect.objectContaining({ customer: "cus_buyer" })
  );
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
