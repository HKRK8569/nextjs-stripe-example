import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import PurchasesPage from "./page";
import { PurchaseList, type Purchases } from "./PurchaseList";

const useSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession } }));

const item: Purchases["items"][number] = {
  id: 9,
  productId: "prod_cup",
  title: "マグカップ",
  description: "陶器製",
  thumbnailUrl: "https://example.com/cup.webp",
  purchasedAt: "2026-12-23T15:00:00.000Z",
  amount: 1200,
};

it.each([
  [{ data: null, isPending: true }, "ログイン状態を確認中"],
  [{ data: null, isPending: false }, "ログインしてください"],
  [{ data: null, error: new Error() }, "ログイン状態を確認できませんでした"],
  [{ data: { user: { id: "buyer" } } }, "所有商品を読み込み中"],
])("認証状態に応じた案内を表示する %j", (session, message) => {
  useSession.mockReturnValue(session);
  const html = renderToStaticMarkup(<PurchasesPage />);
  expect(html).toContain("所有商品</h1>");
  expect(html).toContain('href="/"');
  expect(html).toContain(message);
  expect(html).not.toContain("購入した商品はまだありません");
});

it("所有商品に画像・概要・日本時間の購入日と金額を表示する", () => {
  const html = renderToStaticMarkup(<PurchaseList items={[item]} />);
  expect(html).toContain('src="https://example.com/cup.webp"');
  expect(html).toContain("マグカップ");
  expect(html).toContain("陶器製");
  expect(html).toContain("2026年12月24日 購入");
  expect(html).toContain("¥1,200");
  expect(html).not.toContain("<button");
});

it("商品情報や画像がなくても購入日と購入金額を表示する", () => {
  const missing = {
    ...item,
    title: null,
    description: null,
    thumbnailUrl: null,
  };
  const html = renderToStaticMarkup(<PurchaseList items={[missing]} />);
  expect(html).toContain("商品情報を取得できません");
  expect(html).toContain("画像なし");
  expect(html).toContain("2026年12月24日 購入");
  expect(html).toContain("¥1,200");
  expect(html).not.toContain("<img");
});

it("所有商品がないときは商品一覧に案内する", () => {
  const html = renderToStaticMarkup(<PurchaseList items={[]} />);
  expect(html).toContain("購入した商品はまだありません");
  expect(html).toContain('href="/"');
  expect(html).toContain("商品を探す");
});
