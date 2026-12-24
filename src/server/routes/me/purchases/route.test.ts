import sharp from "sharp";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api-client";
import { app } from "@/server";

const { session, query, list } = vi.hoisted(() => ({
  session: vi.fn(),
  query: vi.fn(),
  list: vi.fn(),
}));

vi.mock("@/server/auth", () => ({ auth: { api: { getSession: session } } }));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(query) };
});
vi.mock("@/server/modules/stripe/client", () => ({
  getStripe: () => ({ products: { list } }),
}));

const url = "/api/me/purchases";
const purchasedAt = new Date("2026-12-23T15:00:00.000Z");

beforeEach(() => {
  vi.resetAllMocks();
  session.mockResolvedValue({ user: { id: "user_buyer" } });
  query.mockResolvedValueOnce({ rows: [["cus_buyer"]] });
});

it("未ログインなら購入情報を取得しない", async () => {
  session.mockResolvedValue(null);
  const response = await app.request(url);
  expect(response.status).toBe(401);
  expect(query).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
});

it("Stripeの顧客情報が未登録なら購入情報を取得しない", async () => {
  query.mockReset().mockResolvedValue({ rows: [] });
  expect((await app.request(url)).status).toBe(409);
  expect(query).toHaveBeenCalledOnce();
  expect(list).not.toHaveBeenCalled();
});

it.each([
  "customerId=cus_other",
  "before=0",
  "before=-1",
  "before=1.5",
  "before=2147483648",
  "before=3&before=1",
])("購入者の指定や不正なカーソルを拒否する (%s)", async (params) => {
  const response = await app.request(`${url}?${params}`);
  expect(response.status).toBe(400);
  expect(query).not.toHaveBeenCalled();
  expect(list).not.toHaveBeenCalled();
});

it("本人の確定済み購入に限定し、販売停止後も画像と購入時の金額を返す", async () => {
  const thumbnail = await sharp({
    create: { width: 640, height: 480, channels: 3, background: "blue" },
  })
    .webp()
    .toBuffer();
  query.mockResolvedValueOnce({
    rows: [
      [12, "prod_cup", 1200, purchasedAt, thumbnail],
      [9, "prod_bag", 800, purchasedAt, null],
    ],
  });
  list.mockResolvedValue({
    data: [
      { id: "prod_other", name: "別の商品" },
      {
        id: "prod_bag",
        name: "バッグ",
        images: ["https://example.com/bag.webp"],
      },
      {
        id: "prod_cup",
        name: "カップ",
        description: "陶器製",
        active: false,
        default_price: { unit_amount: 1500 },
        metadata: { sellerCustomerId: "cus_seller" },
      },
    ],
  });

  const response = await api.me.purchases.$get(
    { query: { before: "15" } },
    { fetch: app.request }
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(query.mock.calls[0][1]).toEqual(["user_buyer"]);
  const [sql, params] = query.mock.calls[1];
  expect(sql).toContain('left join "listing"');
  expect(sql).toContain('"purchase"."customer_id" = $1');
  expect(sql).toContain('"purchase"."purchased_at" is not null');
  expect(sql).toContain('"purchase"."id" < $2');
  expect(sql).toContain('order by "purchase"."id" desc');
  expect(params).toEqual(["cus_buyer", 15, 21]);
  expect(list).toHaveBeenCalledExactlyOnceWith({
    ids: ["prod_cup", "prod_bag"],
    limit: 20,
    expand: ["data.default_price"],
  });
  expect(await response.json()).toEqual({
    items: [
      {
        id: 12,
        productId: "prod_cup",
        title: "カップ",
        description: "陶器製",
        thumbnailUrl: expect.stringMatching(/^data:image\/webp;base64,/),
        amount: 1200,
        purchasedAt: purchasedAt.toISOString(),
      },
      {
        id: 9,
        productId: "prod_bag",
        title: "バッグ",
        description: null,
        thumbnailUrl: "https://example.com/bag.webp",
        amount: 800,
        purchasedAt: purchasedAt.toISOString(),
      },
    ],
    next: null,
  });
});

it("出品とStripeの商品情報がなくても購入記録を返す", async () => {
  query.mockResolvedValueOnce({
    rows: [[7, "prod_old", 500, purchasedAt, null]],
  });
  list.mockResolvedValue({ data: [] });
  const response = await app.request(url);
  expect(await response.json()).toEqual({
    items: [
      {
        id: 7,
        productId: "prod_old",
        title: null,
        description: null,
        thumbnailUrl: null,
        amount: 500,
        purchasedAt: purchasedAt.toISOString(),
      },
    ],
    next: null,
  });
});

it("購入がなければStripeに問い合わせない", async () => {
  query.mockResolvedValueOnce({ rows: [] });
  const response = await app.request(url);
  expect(await response.json()).toEqual({ items: [], next: null });
  expect(list).not.toHaveBeenCalled();
});

it.each([20, 21])(
  "購入が%d件なら続きがある場合だけ次のカーソルを返す",
  async (count) => {
    const rows = Array.from({ length: count }, (_, i) => [
      50 - i,
      `prod_${i}`,
      100,
      purchasedAt,
      null,
    ]);
    query.mockResolvedValueOnce({ rows });
    list.mockResolvedValue({ data: [] });
    const response = await app.request(url);
    const page = await response.json();
    expect(page.items).toHaveLength(20);
    expect(page.next).toBe(count === 21 ? 31 : null);
    expect(list.mock.calls[0][0].ids).toEqual(
      rows.slice(0, 20).map((row) => row[1])
    );
  }
);
