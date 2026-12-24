import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import Home from "./page";

const productsList = vi.hoisted(() => vi.fn());
const { session, query } = vi.hoisted(() => ({
  session: vi.fn(),
  query: vi.fn(),
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "session=test" }),
}));
vi.mock("better-auth", () => ({
  betterAuth: () => ({ api: { getSession: session } }),
}));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(query) };
});

vi.mock("stripe", () => ({
  default: class {
    products = { list: productsList };
  },
}));

vi.mock("@stripe/stripe-js", () => ({ loadStripe: () => null }));

const product = {
  id: "prod_11",
  name: "サンプル商品",
  description: "軽くて持ち運びやすい商品です。",
  default_price: {
    id: "price_11",
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 1200,
  },
};

beforeEach(() => {
  vi.resetAllMocks();
  session.mockResolvedValue({ user: { id: "user_me" } });
  query.mockImplementation(async (sql: string) => ({
    rows: sql.includes("stripe_customer") ? [["cus_me"]] : [],
  }));
});

describe("購入", () => {
  async function renderPage(query: Record<string, string> = {}) {
    return renderToStaticMarkup(
      await Home({
        params: Promise.resolve({}),
        searchParams: Promise.resolve(query),
      })
    );
  }

  it("商品カードにタイトル・概要・価格と購入ボタンを表示し、前後のページにリンクする", async () => {
    productsList.mockResolvedValue({ data: [product], has_more: true });

    const html = await renderPage({ after: "prod_10" });

    expect(productsList).toHaveBeenCalledWith(
      expect.objectContaining({ starting_after: "prod_10" })
    );
    expect(html).toContain("サンプル商品</h2>");
    expect(html).toContain(product.description);
    expect(html).toContain("画像なし");
    expect(html).toContain("1,200円");
    expect(html).toContain(">購入</button>");
    expect(html).not.toContain("商品管理");
    expect(html).not.toContain(">削除</button>");
    expect(html).not.toContain(' disabled=""');
    expect(html).toContain('href="?before=prod_11"');
    expect(html).toContain('href="?after=prod_11"');
  });

  it("公開中の自分と他人の出品を画像付きで表示し、他人の出品だけ購入できる", async () => {
    const thumbnail = await sharp({
      create: { width: 320, height: 320, channels: 3, background: "green" },
    })
      .webp()
      .toBuffer();
    query.mockResolvedValueOnce({ rows: [["cus_me"]] }).mockResolvedValueOnce({
      rows: [
        ["prod_other", "cus_other", thumbnail],
        [product.id, "cus_me", thumbnail],
      ],
    });
    productsList.mockResolvedValue({
      data: [
        product,
        {
          ...product,
          id: "prod_other",
          name: "他の人の商品",
          description: null,
        },
      ],
      has_more: false,
    });
    const html = await renderPage();
    expect(session.mock.calls[0][0].headers.get("cookie")).toBe("session=test");
    expect(query.mock.calls[1][1]).toEqual([product.id, "prod_other"]);
    expect(query).toHaveBeenCalledTimes(3);
    expect(query.mock.calls[2][1]).toEqual([
      "cus_me",
      product.id,
      "prod_other",
    ]);
    expect(html.match(/src="data:image\/webp;base64,/g)).toHaveLength(2);
    expect(html).not.toContain("/api/me/list");
    expect(html).not.toContain("cus_");
    const rows = html.split("</li>");
    expect(rows[0]).toContain(product.description);
    expect(rows[0]).toContain("自分の出品");
    expect(rows[0]).not.toContain(">購入</button>");
    expect(rows[1]).toContain("他の人の商品");
    expect(rows[1]).not.toContain(product.description);
    expect(rows[1]).toContain(">購入</button>");
  });

  it("購入中と購入済みは再読み込み後も購入ボタンを無効にする", async () => {
    productsList.mockResolvedValue({
      data: [product, { ...product, id: "prod_done" }],
      has_more: false,
    });
    query
      .mockResolvedValueOnce({ rows: [["cus_me"]] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [
          [product.id, null],
          ["prod_done", new Date().toISOString()],
        ],
      });
    const html = await renderPage();
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>購入中<\/button>/);
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>購入済み<\/button>/);
    expect(html).not.toContain(">購入</button>");
  });

  it("未ログインでも一覧を閲覧でき、購入にはログインを促す", async () => {
    session.mockResolvedValue(null);
    productsList.mockResolvedValue({ data: [product], has_more: false });
    const html = await renderPage();
    expect(html).toContain(product.name);
    expect(html).toContain("ログインしてください");
    expect(html).not.toContain(">購入</button>");
  });

  it("先頭では前へ、末尾では次へをリンクにしない", async () => {
    productsList
      .mockResolvedValueOnce({ data: [product], has_more: true })
      .mockResolvedValueOnce({ data: [product], has_more: false });
    const first = await renderPage();
    expect(first).not.toContain("?before=");
    expect(first).toContain("?after=");
    const last = await renderPage({ after: "prod_10" });
    expect(last).toContain("?before=");
    expect(last).not.toContain("?after=");
  });

  it("外貨を円表示せず、購入だけを無効にする", async () => {
    const usd = { ...product.default_price, currency: "usd" };
    productsList.mockResolvedValue({
      data: [{ ...product, default_price: usd }],
      has_more: true,
    });

    const html = await renderPage();
    expect(html).toContain("日本円非対応");
    expect(html).not.toContain("1,200円");
    expect(html).toContain('href="?after=prod_11"');
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>購入<\/button>/);
  });

  it("商品がない場合は案内を表示し、ページ移動を隠す", async () => {
    productsList.mockResolvedValue({ data: [], has_more: false });
    const html = await renderPage();
    expect(html).toContain("商品はありません");
    expect(html).not.toContain("商品一覧のページ移動");
  });
});

it.each([
  [null, "価格未設定"],
  [{ ...product.default_price, active: false }, "決済対象外"],
  [{ ...product.default_price, type: "recurring" }, "決済対象外"],
  [{ ...product.default_price, unit_amount: 49 }, "決済対象外"],
] as const)("%j の商品は購入できない", async (price, message) => {
  productsList.mockResolvedValue({
    data: [{ ...product, default_price: price }],
    has_more: false,
  });
  const html = renderToStaticMarkup(
    await Home({
      params: Promise.resolve({}),
      searchParams: Promise.resolve({}),
    })
  );
  expect(html).toContain(message);
  expect(html).toMatch(/<button[^>]* disabled=""[^>]*>購入<\/button>/);
  expect(html).not.toContain("商品一覧のページ移動");
});
