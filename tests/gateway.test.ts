import { test } from "node:test";
import { createHmac } from "node:crypto";
import assert from "node:assert/strict";
import {
  verifiedEvent,
  paymentRequest,
} from "../supabase/functions/razorpay-sandbox/provider.ts";
test("Razorpay raw webhook verification binds merchant, currency, amount and captured payment", () => {
  const payload = paymentRequest(crypto.randomUUID(), 12300);
  assert.equal(payload.notify.sms, false);
  const event = {
    event: "payment_link.paid",
    account_id: "merchant",
    payload: {
      payment_link: {
        entity: {
          ...payload,
          id: "plink_A",
          status: "paid",
          amount_paid: 12300,
        },
      },
      payment: {
        entity: {
          id: "pay_B",
          currency: "INR",
          amount: 12300,
          status: "captured",
          captured: true,
        },
      },
    },
  };
  const raw = () => new TextEncoder().encode(JSON.stringify(event));
  const sign = () =>
    createHmac("sha256", "fixture").update(raw()).digest("hex");
  const original = sign();
  const check = () => verifiedEvent(raw(), "fixture", sign(), "merchant");
  assert.equal(check()?.p_payment, "pay_B");
  assert.throws(() => verifiedEvent(raw(), "fixture", original, "wrong"));
  event.payload.payment.entity.amount++;
  assert.throws(() => verifiedEvent(raw(), "fixture", original, "merchant"));
  assert.throws(check);
  event.payload.payment.entity.amount--;
  event.payload.payment.entity.captured = false;
  assert.throws(check);
});
