import Stripe from "stripe";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/[[...route]]/route";

vi.mock("@/server/auth", () => ({ auth: {} }));
const { query, retrieve, cancel } = vi.hoisted(() => ({
  query: vi.fn(),
  retrieve: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("@/db", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  return { db: drizzle(query) };
});
vi.mock("@/server/modules/stripe/client", () => ({
  getStripe: () => ({ paymentIntents: { retrieve, cancel } }),
}));

const secret = "whsec_test";
const payload = JSON.stringify(
  {
    id: "evt_test",
    object: "event",
    type: "payment_intent.succeeded",
    data: {
      object: {
        id: "pi_test",
        amount_received: 1200,
        customer: "cus_test",
        currency: "jpy",
        client_secret: "pi_test_secret",
      },
    },
  },
  null,
  2
);

function sign(body: string) {
  return Stripe.webhooks.generateTestHeaderString({ payload: body, secret });
}

function send(body: string, signature?: string) {
  return POST(
    new Request("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(signature && { "Stripe-Signature": signature }),
      },
      body,
    })
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  query.mockResolvedValue({ rows: [] });
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", secret);
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("署名済みの決済成功を受信し、IDと入金額、通貨だけを記録する", async () => {
  const res = await send(payload, sign(payload));
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ received: true });
  const [sql, params] = query.mock.calls[0];
  expect(sql).toContain('update "purchase"');
  expect(sql).toContain('"purchased_at" is null');
  expect(params.slice(1)).toEqual(["pi_test", "cus_test", 1200]);
  expect(console.info).toHaveBeenCalledExactlyOnceWith(
    "payment_intent.succeeded",
    {
      eventId: "evt_test",
      paymentIntentId: "pi_test",
      amountReceived: 1200,
      currency: "jpy",
    }
  );
});

it("対象外のイベントはログを出さずに受領する", async () => {
  const body = payload.replace("succeeded", "processing");
  expect((await send(body, sign(body))).status).toBe(200);
  expect(console.info).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});

it("署名がない場合や署名後に本文が変わった場合は拒否する", async () => {
  expect((await send(payload)).status).toBe(400);
  const modified = payload.replace("1200", "1500");
  expect((await send(modified, sign(payload))).status).toBe(400);
  expect(console.info).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});

it("Webhookシークレットが未設定なら決済成功を処理しない", async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await send(payload, sign(payload))).status).toBe(500);
  expect(console.info).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});

it("DB更新失敗時はStripeが再送できるよう500を返す", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  query.mockRejectedValueOnce(new Error("database unavailable"));
  expect((await send(payload, sign(payload))).status).toBe(500);
});

it("キャンセルされた決済の購入中レコードだけを削除する", async () => {
  const body = payload.replace("succeeded", "canceled");
  expect((await send(body, sign(body))).status).toBe(200);
  const [sql, params] = query.mock.calls[0];
  expect(sql).toContain('delete from "purchase"');
  expect(sql).toContain('"purchased_at" is null');
  expect(params).toEqual(["pi_test"]);
});

it("失敗後はStripeで取消済みになってから再購入を許可する", async () => {
  const body = payload.replace("succeeded", "payment_failed");
  query.mockResolvedValueOnce({ rows: [[1]] });
  retrieve.mockResolvedValue({ status: "requires_payment_method" });
  cancel.mockResolvedValue({ status: "canceled" });
  expect((await send(body, sign(body))).status).toBe(200);
  expect(cancel).toHaveBeenCalledWith("pi_test");
  expect(query.mock.calls[1][0]).toContain('delete from "purchase"');
});

it("古い失敗通知が届いても成功した決済を取り消さない", async () => {
  const body = payload.replace("succeeded", "payment_failed");
  query.mockResolvedValueOnce({ rows: [[1]] });
  retrieve.mockResolvedValue({ status: "succeeded" });
  expect((await send(body, sign(body))).status).toBe(200);
  expect(cancel).not.toHaveBeenCalled();
  expect(query).toHaveBeenCalledTimes(1);
});

it("購入レコードのない決済は失敗通知が届いても取り消さない", async () => {
  const body = payload.replace("succeeded", "payment_failed");
  expect((await send(body, sign(body))).status).toBe(200);
  expect(retrieve).not.toHaveBeenCalled();
  expect(cancel).not.toHaveBeenCalled();
});
