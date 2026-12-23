import { beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/[[...route]]/route";
import { api } from "@/lib/api-client";
import { app } from "./index";

const { session, query } = vi.hoisted(() => ({
  session: vi.fn(),
  query: vi.fn(),
}));
vi.mock("@/server/auth", () => ({ auth: { api: { getSession: session } } }));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(query) };
});

const stripe = vi.hoisted(() => ({
  products: { list: vi.fn() },
  prices: { retrieve: vi.fn() },
  paymentIntents: { create: vi.fn(), retrieve: vi.fn(), cancel: vi.fn() },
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
        purchaseStatus: null,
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
    product: { id: "prod_other", name: "マグカップ", active: true },
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 100,
  });
  query
    .mockResolvedValueOnce({ rows: [[1]] })
    .mockResolvedValueOnce({ rows: [[1]] });
  stripe.paymentIntents.create.mockResolvedValue({
    id: "pi_test",
    client_secret: "pi_test_secret",
  });

  const response = await requestPayment();
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(stripe.paymentIntents.create).toHaveBeenCalledWith(
    {
      amount: 100,
      currency: "jpy",
      customer: "cus_buyer",
      metadata: {
        productId: "prod_other",
        productName: "マグカップ",
        attemptId: expect.any(String),
      },
    },
    expect.objectContaining({
      idempotencyKey: expect.stringMatching(/^purchase:cus_buyer:/),
    })
  );
  expect(query.mock.calls[2][1]).toEqual(["cus_buyer", "prod_other", 100]);
  expect(query.mock.calls[3][1]).toEqual(["pi_test", 1]);
  expect(await response.json()).toEqual({
    paymentIntentId: "pi_test",
    clientSecret: "pi_test_secret",
  });
});

it("入力画面の表示ではCustomerSessionのみを作り購入を開始しない", async () => {
  stripe.customerSessions.create.mockResolvedValue({
    client_secret: "cs_test",
  });
  const response = await app.request("/api/payment-intents/session", {
    method: "POST",
  });
  expect(response.status).toBe(201);
  expect(stripe.customerSessions.create).toHaveBeenCalledWith(
    expect.objectContaining({ customer: "cus_buyer" })
  );
  expect(await response.json()).toEqual({
    customerSessionClientSecret: "cs_test",
  });
  expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  expect(query).toHaveBeenCalledTimes(1);
});

it("購入中・購入済みと競合した場合は新しい決済を作らず409を返す", async () => {
  stripe.prices.retrieve.mockResolvedValue({
    id: "price_test",
    product: { id: "prod_other", name: "マグカップ", active: true },
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 100,
  });
  const response = await requestPayment();
  expect(response.status).toBe(409);
  expect(query.mock.calls[2][0]).toContain("on conflict do nothing");
  expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
});

it.each([
  "{",
  "{}",
  JSON.stringify({ priceId: "" }),
  JSON.stringify({ priceId: "invalid" }),
  JSON.stringify({ priceId: "price_test", attemptId: "invalid" }),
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

const requestResult = (paymentIntentId = "pi_test") =>
  api["payment-intents"].result.$post(
    { json: { paymentIntentId } },
    { fetch: app.request }
  );

const payment = {
  customer: "cus_buyer",
  currency: "jpy",
  amount: 1200,
  amount_received: 1200,
  status: "succeeded",
  metadata: {
    productName: "カップ",
    productId: "prod_item",
    attemptId: "attempt",
  },
  client_secret: "sensitive",
};

it.each([
  ["succeeded", 1200],
  ["processing", 0],
])("本人の決済結果 %s は状態・商品名・金額だけを返す", async (status, received) => {
  stripe.paymentIntents.retrieve.mockResolvedValue({
    ...payment,
    status,
    amount_received: received,
  });
  const response = await requestResult();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toContain("no-store");
  expect(stripe.paymentIntents.retrieve).toHaveBeenCalledWith("pi_test");
  expect(await response.json()).toEqual({
    status,
    productName: "カップ",
    amount: 1200,
  });
});

it("未ログインなら決済結果を取得しない", async () => {
  session.mockResolvedValue(null);
  expect((await requestResult()).status).toBe(401);
  expect(stripe.paymentIntents.retrieve).not.toHaveBeenCalled();
});

it.each(["pi_test_secret_abc", "invalid", "pi_"])(
  "不正な決済ID %s をStripeに送信しない",
  async (id) => {
    expect((await requestResult(id)).status).toBe(400);
    expect(stripe.paymentIntents.retrieve).not.toHaveBeenCalled();
  }
);

it.each([
  { customer: "cus_other" },
  { currency: "usd" },
  { metadata: {} },
])("他人やアプリ外の決済 %j は明細を返さない", async (fields) => {
  stripe.paymentIntents.retrieve.mockResolvedValue({ ...payment, ...fields });
  const response = await requestResult();
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "決済が見つかりません。" });
});

it.each([
  [null, "pending"],
  [new Date().toISOString(), "purchased"],
])("購入状態を本人の商品に限定して返す (%s)", async (purchasedAt, status) => {
  query.mockResolvedValueOnce({
    rows: [
      [1, "cus_buyer", "prod_test", "pi_test", 100, new Date(), purchasedAt],
    ],
  });
  const response = await api["payment-intents"].status.$post(
    { json: { productId: "prod_test" } },
    { fetch: app.request }
  );
  expect(response.status).toBe(200);
  expect(query.mock.calls[1][1]).toEqual(["cus_buyer", "prod_test"]);
  expect(await response.json()).toEqual({ status });
});

it("他の購入者の購入状態は指定できない", async () => {
  const response = await app.request("/api/payment-intents/status", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId: "prod_test", customerId: "cus_other" }),
  });
  expect(response.status).toBe(400);
  expect(query).toHaveBeenCalledTimes(1);
});

it.each(["succeeded", "processing", "requires_action"])(
  "30分経過してもStripeの状態が%sなら再購入を許可しない",
  async (status) => {
    query.mockResolvedValueOnce({
      rows: [[1, "cus_buyer", "prod_test", "pi_test", 100, new Date(0), null]],
    });
    stripe.paymentIntents.retrieve.mockResolvedValue({ status });
    const response = await api["payment-intents"].status.$post(
      { json: { productId: "prod_test" } },
      { fetch: app.request }
    );
    expect(await response.json()).toEqual({ status: "pending" });
    expect(stripe.paymentIntents.cancel).not.toHaveBeenCalled();
  }
);

it("古い決済の失敗を通知しても新しい購入は取り消さない", async () => {
  query.mockResolvedValueOnce({
    rows: [[1, "cus_buyer", "prod_test", "pi_new", 100, new Date(), null]],
  });
  const response = await api["payment-intents"].status.$post(
    { json: { productId: "prod_test", failedIntentId: "pi_old" } },
    { fetch: app.request }
  );
  expect(await response.json()).toEqual({ status: "pending" });
  expect(stripe.paymentIntents.retrieve).not.toHaveBeenCalled();
  expect(query).toHaveBeenCalledTimes(2);
});

it("期限切れの仮登録は決済IDが未設定の場合だけ削除して購入状態を再確認する", async () => {
  query
    .mockResolvedValueOnce({
      rows: [[1, "cus_buyer", "prod_test", null, 100, new Date(0), null]],
    })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [["prod_test", null]] });
  const response = await api["payment-intents"].status.$post(
    { json: { productId: "prod_test" } },
    { fetch: app.request }
  );
  const [sql, params] = query.mock.calls[2];
  expect(sql).toContain('delete from "purchase"');
  expect(sql).toContain('"payment_intent_id" is null');
  expect(params).toEqual([1]);
  expect(await response.json()).toEqual({ status: "pending" });
});

it("30分以上放置された未決済の注文は取り消して再購入できる", async () => {
  query.mockResolvedValueOnce({
    rows: [[1, "cus_buyer", "prod_test", "pi_test", 100, new Date(0), null]],
  });
  stripe.paymentIntents.retrieve.mockResolvedValue({
    status: "requires_payment_method",
  });
  stripe.paymentIntents.cancel.mockResolvedValue({ status: "canceled" });
  const response = await api["payment-intents"].status.$post(
    { json: { productId: "prod_test" } },
    { fetch: app.request }
  );
  expect(stripe.paymentIntents.cancel).toHaveBeenCalledWith("pi_test");
  expect(query.mock.calls[2][0]).toContain('delete from "purchase"');
  expect(await response.json()).toEqual({ status: null });
});

it("決済APIの応答を受け取れなかった場合は同じ試行IDで再開できる", async () => {
  const attemptId = crypto.randomUUID();
  stripe.prices.retrieve.mockResolvedValue({
    id: "price_test",
    product: { id: "prod_other", name: "マグカップ", active: true },
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 100,
  });
  query
    .mockResolvedValueOnce({ rows: [["cus_seller"]] })
    .mockResolvedValueOnce({ rows: [] })
    .mockResolvedValueOnce({ rows: [["pi_original"]] });
  stripe.paymentIntents.retrieve.mockResolvedValue({
    id: "pi_original",
    status: "requires_payment_method",
    client_secret: "pi_secret",
    customer: "cus_buyer",
    amount: 100,
    currency: "jpy",
    metadata: { attemptId, productId: "prod_other" },
  });
  const response = await api["payment-intents"].$post(
    { json: { priceId: "price_test", attemptId } },
    { fetch: app.request }
  );
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual({
    paymentIntentId: "pi_original",
    clientSecret: "pi_secret",
  });
  expect(stripe.paymentIntents.create).not.toHaveBeenCalled();
  expect(query.mock.calls[3][1]).toEqual(["cus_buyer", "prod_other"]);
});
