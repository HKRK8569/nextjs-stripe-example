import { expect, it } from "vitest";
import { getJpyPrice } from "./schemas";

const price = {
  id: "price_test",
  active: true,
  type: "one_time",
  currency: "jpy",
  unit_amount: 50,
};

it("最低金額の円建て都度払い価格を変換する", () => {
  expect(getJpyPrice(price)).toEqual({ id: price.id, amount: 50 });
});

it.each([null, "price_unexpanded"])(
  "価格情報がない場合は未設定とする %j",
  (input) => {
    expect(getJpyPrice(input)).toEqual({ error: "missing" });
  }
);

it.each(["usd", "eur", undefined])(
  "日本円以外の通貨を区別する %j",
  (currency) => {
    expect(getJpyPrice({ ...price, currency })).toEqual({ error: "currency" });
  }
);

it.each([
  { active: false },
  { type: "recurring" },
  { unit_amount: "500" },
  { unit_amount: 49 },
  { unit_amount: 50.5 },
  { unit_amount: null },
  { unit_amount: Number.MAX_SAFE_INTEGER + 1 },
])("決済できない価格を区別する %j", (invalid) => {
  expect(getJpyPrice({ ...price, ...invalid })).toEqual({
    error: "unavailable",
  });
});
