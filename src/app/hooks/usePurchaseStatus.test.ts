import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { watchPurchase } from "./usePurchaseStatus";

const check = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", () => ({
  api: { "payment-intents": { status: { $post: check } } },
}));

beforeEach(() => {
  vi.useFakeTimers();
  check
    .mockReset()
    .mockImplementation(async () => Response.json({ status: "pending" }));
});

afterEach(() => {
  vi.useRealTimers();
});

it("1分で確認を止め、手動再確認時に購入済みを取得できる", async () => {
  const result = vi.fn();
  const pause = vi.fn();
  watchPurchase("prod_test", undefined, result, pause);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(pause).toHaveBeenCalledOnce();
  expect(result).not.toHaveBeenCalled();
  const calls = check.mock.calls.length;
  expect(calls).toBeGreaterThan(1);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(check).toHaveBeenCalledTimes(calls);
  check.mockResolvedValueOnce(Response.json({ status: "purchased" }));
  watchPurchase("prod_test", undefined, result, pause);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(result).toHaveBeenCalledExactlyOnceWith("purchased");
  expect(check).toHaveBeenCalledTimes(calls + 1);
  expect(pause).toHaveBeenCalledOnce();
});

it("通信障害で購入を許可せず取り消し確認後にだけボタンを戻す", async () => {
  const result = vi.fn();
  check
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ status: null }));
  watchPurchase("prod_test", "pi_failed", result, vi.fn());
  await vi.advanceTimersByTimeAsync(500);
  expect(result).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1000);
  expect(check.mock.calls[1][0].json).toEqual({
    productId: "prod_test",
    failedIntentId: "pi_failed",
  });
  expect(result).toHaveBeenCalledExactlyOnceWith(null);
});

it("画面を離れたら遅れて届いた応答を無視する", async () => {
  const result = vi.fn();
  const pause = vi.fn();
  check.mockResolvedValueOnce(Response.json({ status: "purchased" }));
  const stop = watchPurchase("prod_test", undefined, result, pause);
  stop();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(result).not.toHaveBeenCalled();
  expect(pause).not.toHaveBeenCalled();
});
