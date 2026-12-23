import sharp from "sharp";
import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";
import { DELETE, PATCH } from "@/app/api/[[...route]]/route";
import { api } from "@/lib/api-client";
import { app } from "@/server";
import { maxFileSize } from "./upload";

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  session: vi.fn(),
  create: vi.fn(),
  list: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/server/auth", () => ({ auth: { api: { getSession: mocks.session } } }));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(mocks.query) };
});
vi.mock("@/server/modules/stripe/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/modules/stripe/client")>()),
  getStripe: () => ({ products: mocks }),
}));

const url = "http://localhost:3000/api/me/list";
const rpc = { fetch: app.request };
const updateStatus = (status: string) =>
  PATCH(
    new Request(`${url}/12`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    })
  );
const remove = () => DELETE(new Request(`${url}/12`, { method: "DELETE" }));
const image = () => app.request(`${url}/12/thumbnail`);
const product = {
  id: "prod_mine",
  name: "カップ",
  description: "陶器製",
  default_price: { unit_amount: 500 },
  active: true,
};
const item = {
  id: 12,
  title: product.name,
  description: product.description,
  price: 500,
  thumbnailUrl: "/api/me/list/12/thumbnail",
  status: "active",
};

const png = await sharp({
  create: { width: 800, height: 400, channels: 3, background: "blue" },
})
  .png()
  .toBuffer();
const form = {
  title: " カップ ",
  description: "陶器製",
  price: "500",
  thumbnail: new File([new Uint8Array(png)], "cup.png", { type: "image/png" }),
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ user: { id: "user_a" } });
  mocks.query.mockResolvedValueOnce({ rows: [["cus_a"]] });
});

it("未ログインの全操作を拒否する", async () => {
  mocks.session.mockResolvedValue(null);
  const responses = await Promise.all([
    app.request(url),
    app.request(url, { method: "POST" }),
    updateStatus("paused"),
    updateStatus("active"),
    remove(),
    image(),
  ]);
  for (const response of responses) expect(response.status).toBe(401);
  expect(mocks.query).not.toHaveBeenCalled();
});

it("別オリジンからの出品を拒否する", async () => {
  const res = await app.request(url, {
    method: "POST",
    headers: { origin: "https://other.example" },
  });
  expect(res.status).toBe(403);
  expect(mocks.create).not.toHaveBeenCalled();
});

it("Customer未登録時はデモ顧客を使わない", async () => {
  mocks.query.mockReset().mockResolvedValue({ rows: [] });
  expect((await app.request(url)).status).toBe(409);
  expect(mocks.list).not.toHaveBeenCalled();
});

it("本人のIDだけを指定し、停止中を含めて新しい順に返す", async () => {
  mocks.query.mockResolvedValueOnce({
    rows: [
      [12, product.id],
      [9, "prod_old"],
    ],
  });
  mocks.list.mockResolvedValue({
    data: [
      { ...product, id: "prod_other" },
      { ...product, id: "prod_old", active: false },
      product,
    ],
  });
  const response = await api.me.list.$get({ query: { before: "15" } }, rpc);
  expect(mocks.query.mock.calls[0][1]).toEqual(["user_a"]);
  expect(mocks.query.mock.calls[1][1]).toEqual(["cus_a", 15, 21]);
  expect(mocks.list).toHaveBeenCalledWith({
    ids: [product.id, "prod_old"],
    limit: 20,
    expand: ["data.default_price"],
  });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({
    items: [
      item,
      {
        ...item,
        id: 9,
        thumbnailUrl: "/api/me/list/9/thumbnail",
        status: "paused",
      },
    ],
    next: null,
  });
});

it("21件以上あるときは20件目のIDを次ページのカーソルにする", async () => {
  const rows = Array.from({ length: 21 }, (_, i) => [50 - i, `prod_${i}`]);
  mocks.query.mockResolvedValueOnce({ rows });
  mocks.list.mockResolvedValue({
    data: rows.map(([, id]) => ({ ...product, id })),
  });
  const res = await app.request(url);
  const page = await res.json();
  expect(page.next).toBe(31);
  expect(page.items).toHaveLength(20);
});

it("出品がなければStripeに全商品を問い合わせない", async () => {
  mocks.query.mockResolvedValueOnce({ rows: [] });
  const response = await app.request(url);
  expect(await response.json()).toEqual({ items: [], next: null });
  expect(mocks.list).not.toHaveBeenCalled();
});

it("画像を縮小して本人のCustomerに紐付け、円建てで出品する", async () => {
  mocks.query.mockResolvedValueOnce({ rows: [[12]] });
  mocks.create.mockResolvedValue(product);
  const response = await api.me.list.$post({ form }, rpc);
  expect(response.status).toBe(201);
  expect(await response.json()).toEqual(item);
  const [customerId, productId, data] = mocks.query.mock.calls[1][1];
  expect(customerId).toBe("cus_a");
  expect(productId).toMatch(/^prod_/);
  expect(await sharp(data).metadata()).toMatchObject({
    format: "webp",
    width: 640,
    height: 320,
  });
  expect(mocks.create).toHaveBeenCalledWith({
    id: productId,
    name: product.name,
    description: product.description,
    metadata: { sellerCustomerId: customerId },
    default_price_data: { currency: "jpy", unit_amount: 500 },
    expand: ["default_price"],
  });
});

it.each([
  ["price", "49"],
  ["price", "50.1"],
  ["price", "1e3"],
  ["description", " "],
  ["title", ""],
  ["customerId", "cus_other"],
  ["thumbnail", new File(["bad"], "fake.jpg", { type: "image/jpeg" })],
  [
    "thumbnail",
    new File([new Uint8Array(png)], "fake.jpg", { type: "image/jpeg" }),
  ],
] as const)("不正なフォーム項目 %s を拒否する", async (key, value) => {
  const response = await api.me.list.$post(
    { form: { ...form, [key]: value } },
    rpc
  );
  expect(response.status).toBe(400);
  expect(mocks.query).toHaveBeenCalledTimes(1);
  expect(mocks.create).not.toHaveBeenCalled();
});

it("4MiBを超える画像は保存しない", async () => {
  const thumbnail = new File([new Uint8Array(maxFileSize + 1)], "big.png", {
    type: "image/png",
  });
  const res = await api.me.list.$post({ form: { ...form, thumbnail } }, rpc);
  expect(res.status).toBe(413);
  expect(mocks.create).not.toHaveBeenCalled();
});

it("他人の画像取得・停止・再開・削除では存在を明かさず更新しない", async () => {
  mocks.query.mockReset().mockImplementation(async (sql, params) => {
    if (sql.includes("stripe_customer")) return { rows: [["cus_a"]] };
    expect(params).toEqual(["cus_a", 12]);
    return { rows: [] };
  });
  expect((await image()).status).toBe(404);
  expect((await updateStatus("paused")).status).toBe(404);
  expect((await updateStatus("active")).status).toBe(404);
  expect((await remove()).status).toBe(404);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("本人にだけWebPを返しキャッシュしない", async () => {
  const data = Buffer.from("image");
  mocks.query.mockResolvedValueOnce({ rows: [[data]] });
  const res = await image();
  expect(res.headers.get("content-type")).toBe("image/webp");
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect(Buffer.from(await res.arrayBuffer())).toEqual(data);
});

it.each([
  ["paused", false],
  ["active", true],
] as const)(
  "出品状態を %s に変更し、管理一覧に残す",
  async (status, active) => {
    mocks.query.mockResolvedValueOnce({ rows: [[product.id]] });
    expect((await updateStatus(status)).status).toBe(204);
    expect(mocks.update).toHaveBeenCalledWith(product.id, { active });
    expect(mocks.query).toHaveBeenCalledTimes(2);
  }
);

it("PATCHでは削除を指定できない", async () => {
  expect((await updateStatus("deleted")).status).toBe(400);
  expect(mocks.update).not.toHaveBeenCalled();
  expect(mocks.query).toHaveBeenCalledTimes(1);
});

it("削除時は非公開にしてから本人の出品と画像を消す", async () => {
  mocks.query
    .mockResolvedValueOnce({ rows: [[product.id]] })
    .mockResolvedValueOnce({ rows: [] });
  expect((await remove()).status).toBe(204);
  expect(mocks.update).toHaveBeenCalledWith(product.id, { active: false });
  expect(mocks.query.mock.calls[2][0]).toContain('delete from "listing"');
  expect(mocks.query.mock.calls[2][1]).toEqual(["cus_a", 12]);
});

it("Stripeが商品作成を拒否したら仮登録した出品を削除する", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    mocks.query
      .mockResolvedValueOnce({ rows: [[12]] })
      .mockResolvedValueOnce({ rows: [] });
    mocks.create.mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({ message: "invalid" })
    );
    const response = await api.me.list.$post({ form }, rpc);
    expect(response.status).toBe(500);
    expect(mocks.query.mock.calls[2][0]).toContain('delete from "listing"');
    expect(mocks.query.mock.calls[2][1]).toEqual(["cus_a", 12]);
  } finally {
    log.mockRestore();
  }
});

it.each([
  ["削除", remove],
  ["再開", () => updateStatus("active")],
] as const)(
  "Stripeで%sに失敗した場合は管理一覧と画像を残す",
  async (_, request) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      mocks.query.mockResolvedValueOnce({ rows: [[product.id]] });
      mocks.update.mockRejectedValue(new Error("timeout"));
      expect((await request()).status).toBe(500);
      expect(mocks.query).toHaveBeenCalledTimes(2);
    } finally {
      log.mockRestore();
    }
  }
);
