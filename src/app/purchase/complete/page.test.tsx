import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import PurchaseComplete from "./page";

const { requestResult, redirect } = vi.hoisted(() => ({
  requestResult: vi.fn(),
  redirect: vi.fn(() => {
    throw new Error("redirect");
  }),
}));

vi.mock("next/navigation", () => ({ redirect }));
vi.mock("@/app/api/server-client", () => ({
  serverApi: { "payment-intents": { result: { $post: requestResult } } },
}));

const payment = {
  amount: 1200,
  status: "succeeded",
  productName: "カップ",
};

beforeEach(() => {
  vi.clearAllMocks();
  requestResult.mockResolvedValue(Response.json(payment));
});

async function render(
  query: Record<string, string> = { payment_intent: "pi_test" }
) {
  return renderToStaticMarkup(
    await PurchaseComplete({ searchParams: Promise.resolve(query) })
  );
}

it("戻り先URLのシークレットと自己申告の結果を除外する", async () => {
  await expect(
    render({
      payment_intent: "pi_test",
      payment_intent_client_secret: "sensitive",
      redirect_status: "succeeded",
    })
  ).rejects.toThrow("redirect");
  expect(redirect).toHaveBeenCalledWith(
    "/purchase/complete?payment_intent=pi_test"
  );
  expect(requestResult).not.toHaveBeenCalled();
});

it.each([
  ["succeeded", "お支払いが完了しました"],
  ["processing", "お支払いを処理しています"],
  ["requires_action", "追加認証が必要です"],
  ["requires_payment_method", "お支払いに失敗しました"],
  ["canceled", "お支払いがキャンセルされました"],
  ["requires_capture", "お支払いの確定待ちです"],
  ["requires_confirmation", "お支払いの確定待ちです"],
])(
  "Stripeの決済状態 %s に応じて結果と明細を表示する",
  async (status, title) => {
    requestResult.mockResolvedValue(Response.json({ ...payment, status }));
    const html = await render();
    expect(requestResult).toHaveBeenCalledWith({
      json: { paymentIntentId: "pi_test" },
    });
    expect(html).toContain(title);
    expect(html).toContain("カップ");
    expect(html).toContain("1,200円");
    expect(html).toContain("商品一覧に戻る");
  }
);

it("決済IDなし、不正なIDではAPIを呼ばない", async () => {
  await render({});
  await render({ payment_intent: "pi_test_secret_abc" });
  expect(requestResult).not.toHaveBeenCalled();
});

it("未ログイン時はログインを案内する", async () => {
  requestResult.mockResolvedValue(new Response(null, { status: 401 }));
  expect(await render()).toContain("ログインしてください");
});

it("決済を取得できないときは明細や成功を表示しない", async () => {
  requestResult
    .mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockRejectedValueOnce(new Error("internal"));
  for (let i = 0; i < 3; i++) {
    const html = await render();
    expect(html).toContain("お支払い結果を確認できません");
    expect(html).not.toContain("お支払いが完了しました");
    expect(html).not.toContain("カップ");
    expect(html).not.toContain("1,200円");
  }
});
