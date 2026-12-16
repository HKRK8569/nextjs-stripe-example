import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import List from "./list/page";
import Home from "./page";

const productsList = vi.hoisted(() => vi.fn());

vi.mock("stripe", () => ({
  default: class {
    products = { list: productsList };
  },
}));

vi.mock("@stripe/stripe-js", () => ({ loadStripe: () => null }));

const product = {
  id: "prod_11",
  name: "サンプル商品",
  default_price: {
    id: "price_11",
    active: true,
    type: "one_time",
    currency: "jpy",
    unit_amount: 1200,
  },
};

beforeEach(() => {
  productsList.mockReset();
});

describe.each([
  { screen: "購入", Page: Home, action: "購入" },
  { screen: "商品管理", Page: List, action: "削除" },
])("$screen", ({ Page, action }) => {
  async function renderPage(query: Record<string, string> = {}) {
    return renderToStaticMarkup(
      await Page({
        params: Promise.resolve({}),
        searchParams: Promise.resolve(query),
      })
    );
  }

  it("商品と操作ボタンを表示し、前後のページにリンクする", async () => {
    productsList.mockResolvedValue({ data: [product], has_more: true });

    const html = await renderPage({ after: "prod_10" });

    expect(productsList).toHaveBeenCalledWith(
      expect.objectContaining({ starting_after: "prod_10" })
    );
    expect(html).toContain("サンプル商品");
    expect(html).toContain("1,200円");
    expect(html).toContain(`>${action}</button>`);
    expect(html).not.toContain(' disabled=""');
    expect(html).toContain('href="?before=prod_11"');
    expect(html).toContain('href="?after=prod_11"');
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
    if (action === "購入") {
      expect(html).toMatch(/<button[^>]* disabled=""[^>]*>購入<\/button>/);
    } else {
      expect(html).toContain(">削除</button>");
      expect(html).not.toContain(' disabled=""');
    }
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
