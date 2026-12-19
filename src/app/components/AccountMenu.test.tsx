import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AccountMenu } from "./AccountMenu";

const useSession = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth-client", () => ({ authClient: { useSession } }));

it.each([true, false])(
  "未ログイン時はログインボタンを表示する (Google設定 %s)",
  (googleEnabled) => {
    useSession.mockReturnValue({ data: null, isPending: false });
    const html = renderToStaticMarkup(
      <AccountMenu googleEnabled={googleEnabled} />,
    );
    expect(html).toContain("ログイン</button>");
    expect(html).not.toContain('data-slot="avatar"');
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
