import { Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ListingDialog } from "./ListingDialog";
import { ListingRow } from "./ListingRow";
import ListingPage, { type Listing } from "./page";

const useSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession } }));
// 静的レンダリングでも操作メニューの内容を確認できるようにする。
vi.mock(import("@radix-ui/react-dropdown-menu"), async (importOriginal) => {
  const menu = await importOriginal();
  return {
    ...menu,
    Root: ({ children }: { children?: ReactNode }) => (
      <menu.Root defaultOpen>{children}</menu.Root>
    ),
    Portal: Fragment,
  };
});

const item: Listing = {
  id: 12,
  title: "マグカップ",
  description: "陶器製",
  price: 1200,
  status: "active",
  thumbnailUrl: "/api/me/list/12/thumbnail",
};

it("未ログインで商品管理を開くとログインを案内し、出品操作を表示しない", () => {
  useSession.mockReturnValue({ data: null, isPending: false });
  const html = renderToStaticMarkup(<ListingPage />);
  expect(html).toContain("ログインしてください");
  expect(html).not.toContain("出品する");
  expect(html).toContain('href="/"');
});

it("本人用の画像URLを直接使用し、商品情報と出品状態を表示する", () => {
  const html = renderToStaticMarkup(
    <ListingRow item={item} disabled={false} onAction={vi.fn()} />
  );
  expect(html).toContain('src="/api/me/list/12/thumbnail"');
  expect(html).toContain("マグカップ");
  expect(html).toContain("陶器製");
  expect(html).toContain("¥1,200");
  expect(html).toContain("出品中");
  expect(html).toContain("出品停止");
  expect(html).not.toContain("出品再開");
});

it("停止中の商品では価格が未設定でも操作メニューを表示する", () => {
  const html = renderToStaticMarkup(
    <ListingRow
      item={{ ...item, status: "paused", price: null, description: null }}
      disabled={false}
      onAction={vi.fn()}
    />
  );
  expect(html).toContain("停止中");
  expect(html).toContain("出品再開");
  expect(html).not.toContain("出品停止");
  expect(html).toContain("価格未設定");
  expect(html).toContain('aria-label="マグカップの操作"');
});

it.each([
  ["pause", "出品を再開できます"],
  ["resume", "商品一覧に再び表示されます"],
  ["delete", "取り消せません"],
] as const)("操作の確定前に商品名と注意点を表示する (%s)", (type, warning) => {
  const html = renderToStaticMarkup(
    <ListingDialog
      action={{ type, item }}
      onClose={vi.fn()}
      onSuccess={vi.fn()}
    />
  );
  expect(html).toContain(item.title);
  expect(html).toContain(warning);
  expect(html).toContain("キャンセル");
});
