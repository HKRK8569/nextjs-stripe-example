import { Fragment, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccountMenu } from "./AccountMenu";

const useSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession } }));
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

it.each([true, false])(
  "未ログイン時はログインボタンを表示する (Google設定 %s)",
  (googleEnabled) => {
    useSession.mockReturnValue({ data: null, isPending: false });
    const html = renderToStaticMarkup(
      <AccountMenu googleEnabled={googleEnabled} />,
    );
    expect(html).toContain("ログイン</button>");
    expect(html).not.toContain('data-slot="avatar"');
    expect(html).not.toContain('href="/me/purchases"');
  },
);

it("ログイン中に画像がなければアイコンに名前の頭文字を表示する", () => {
  useSession.mockReturnValue({
    data: {
      user: { name: "田中 花子", email: "test@example.com", image: null },
    },
    isPending: false,
  });
  const html = renderToStaticMarkup(<AccountMenu googleEnabled />);
  expect(html).toContain('aria-label="アカウントメニュー"');
  expect(html).toContain('data-slot="avatar-fallback"');
  expect(html).toContain(">田</span>");
  expect(html).not.toContain("ログイン</button>");
});

it("ログイン中のメニューから所有商品と商品管理をそれぞれ開ける", () => {
  useSession.mockReturnValue({
    data: { user: { name: "田中", email: "test@example.com" } },
    isPending: false,
  });
  const html = renderToStaticMarkup(<AccountMenu googleEnabled />);
  expect(html).toMatch(/href="\/me\/purchases"[^>]*>.*?所有商品<\/a>/);
  expect(html).toMatch(/href="\/me\/list"[^>]*>.*?商品管理<\/a>/);
});
