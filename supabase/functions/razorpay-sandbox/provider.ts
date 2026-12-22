import { createHmac, timingSafeEqual } from "node:crypto";

export function verifiedEvent(
  raw: Uint8Array,
  secret: string,
  signature: string,
  merchant: string,
) {
  if (!secret || !merchant || !/^[0-9a-f]{64}$/i.test(signature))
    throw Error("Signature unavailable");
  const expected = createHmac("sha256", secret).update(raw).digest();
  if (
    !timingSafeEqual(
      expected,
      Uint8Array.from(signature.match(/../g)!, (x) => parseInt(x, 16)),
    )
  )
    throw Error("Invalid signature");
  const body = JSON.parse(new TextDecoder().decode(raw));
  if (body.account_id !== merchant) throw Error("Wrong merchant");
  if (
    ![
      "payment_link.paid",
      "payment_link.expired",
      "payment_link.cancelled",
    ].includes(body.event)
  )
    return null;
  const link = body.payload?.payment_link?.entity;
  const payment = body.payload?.payment?.entity;
  const state = body.event.split(".")[1];
  if (
    !link ||
    link.currency !== "INR" ||
    !Number.isSafeInteger(link.amount) ||
    link.amount <= 0 ||
    link.status !== state ||
    !link.reference_id ||
    !link.id
  )
    throw Error("Invalid payment link");
  if (
    state === "paid" &&
    (!payment ||
      payment.status !== "captured" ||
      payment.captured !== true ||
      payment.amount !== link.amount ||
      payment.currency !== "INR" ||
      link.amount_paid !== link.amount ||
      !payment.id)
  )
    throw Error("Capture mismatch");
  return {
    p_id: link.reference_id,
    p_provider: link.id,
    p_amount: link.amount,
    p_state: state,
    p_payment: payment?.id ?? null,
  };
}

export function paymentRequest(id: string, amount: number) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 100 ||
    !/^[a-f0-9-]{36}$/.test(id)
  )
    throw Error("Invalid order");
  return {
    reference_id: id,
    amount,
    currency: "INR",
    accept_partial: false,
    description: "EMI payment",
    notify: { sms: false, email: false },
    reminder_enable: false,
  };
}
