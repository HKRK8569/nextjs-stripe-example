import Stripe from "stripe";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/[[...route]]/route";

vi.mock("@/lib/auth", () => ({ auth: {} }));
vi.mock("@/db", () => ({ db: {} }));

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
  const body = payload.replace("succeeded", "payment_failed");
  expect((await send(body, sign(body))).status).toBe(200);
  expect(console.info).not.toHaveBeenCalled();
});

it("署名がない場合や署名後に本文が変わった場合は拒否する", async () => {
  expect((await send(payload)).status).toBe(400);
  const modified = payload.replace("1200", "1500");
  expect((await send(modified, sign(payload))).status).toBe(400);
  expect(console.info).not.toHaveBeenCalled();
});

it("Webhookシークレットが未設定なら決済成功を処理しない", async () => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await send(payload, sign(payload))).status).toBe(500);
  expect(console.info).not.toHaveBeenCalled();
});
