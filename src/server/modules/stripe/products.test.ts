import Stripe from "stripe";
import { beforeEach, expect, it, vi } from "vitest";
import { listActiveProducts } from "./products";

const list = vi.hoisted(() => vi.fn());
vi.mock("./client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./client")>()),
  getStripe: () => ({ products: { list } }),
}));

beforeEach(() => {
  list.mockReset();
});

it.each([
  [{ after: "prod_a" }, { starting_after: "prod_a" }],
  [{ before: "prod_b" }, { ending_before: "prod_b" }],
])("公開商品の価格とカーソルを指定して取得する %j", async (cursor, params) => {
  await listActiveProducts({ limit: 5, ...cursor });
  expect(list).toHaveBeenCalledWith({
    active: true,
    limit: 5,
    expand: ["data.default_price"],
    ...params,
  });
});

it.each(["starting_after", "ending_before"])(
  "Stripeがカーソル %s を拒否した場合はnullを返す",
  async (param) => {
    list.mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({ param })
    );
    const cursor =
      param === "starting_after" ? { after: "a" } : { before: "b" };
    expect(await listActiveProducts({ limit: 5, ...cursor })).toBeNull();
  }
);

it("カーソル以外のパラメーターエラーを呼び出し元に返す", async () => {
  const error = new Stripe.errors.StripeInvalidRequestError({ param: "limit" });
  list.mockRejectedValue(error);
  await expect(listActiveProducts({ limit: 101, after: "a" })).rejects.toBe(
    error
  );
});

it("カーソルの商品が存在しないときだけresource_missingを処理する", async () => {
  const error = new Stripe.errors.StripeInvalidRequestError({
    code: "resource_missing",
  });
  list.mockRejectedValue(error);
  expect(
    await listActiveProducts({ limit: 5, before: "prod_missing" })
  ).toBeNull();
  await expect(listActiveProducts({ limit: 5 })).rejects.toBe(error);
});

it("通信エラーを無効なカーソルとして扱わない", async () => {
  const error = new Error("通信エラー");
  list.mockRejectedValue(error);
  await expect(listActiveProducts({ limit: 5, after: "prod_1" })).rejects.toBe(
    error
  );
});
