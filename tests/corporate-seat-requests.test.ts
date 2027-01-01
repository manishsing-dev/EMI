import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseSeatRequests,
  parseSeatRequestForm,
  parseSeatReviewForm,
} from "../admin-web/src/modules/corporate/lib/seat-requests.ts";
const company = "10000000-0000-4000-8000-000000000001",
  other = "10000000-0000-4000-8000-000000000002";
const row = {
  id: "20000000-0000-4000-8000-000000000001",
  company_id: company,
  company_name: "Synthetic company",
  seats: 20,
  reason: "Synthetic request",
  state: "pending",
  response: null,
};
test("seat requests reject foreign company, duplicate pending, malformed, unbounded and non-pending reviewer rows", () => {
  assert.deepEqual(
    parseSeatRequests([{ ...row, private: "omitted" }], company),
    [row],
  );
  assert.deepEqual(parseSeatRequests([row]), [row]);
  assert.deepEqual(parseSeatRequests([], company), []);
  for (const bad of [
    null,
    [row, row],
    [{ ...row, company_id: other }],
    [{ ...row, seats: 100001 }],
    [{ ...row, reason: "x" }],
    [{ ...row, response: "wrong state" }],
    new Array(51).fill(row),
  ])
    assert.throws(() => parseSeatRequests(bad, company));
  assert.throws(() =>
    parseSeatRequests([
      { ...row, state: "approved", response: "Synthetic approval" },
    ]),
  );
  assert.throws(() =>
    parseSeatRequests(
      [row, { ...row, id: "30000000-0000-4000-8000-000000000001" }],
      company,
    ),
  );
  assert.equal(
    parseSeatRequests(
      [{ ...row, state: "approved", response: "Synthetic approval" }],
      company,
    )[0].state,
    "approved",
  );
});
test("seat request and reviewer forms enforce existing limits and permitted decisions", () => {
  const f = new FormData();
  f.set("quantity", "12");
  f.set("reason", "  Synthetic request  ");
  assert.deepEqual(parseSeatRequestForm(f), {
    seats: 12,
    reason: "Synthetic request",
  });
  for (const n of ["0", "100001", "1e2", "2.5"]) {
    f.set("quantity", n);
    assert.throws(() => parseSeatRequestForm(f));
  }
  f.set("decision", "annual");
  f.set("response", "  Synthetic review  ");
  assert.deepEqual(parseSeatReviewForm(f), {
    decision: "annual",
    response: "Synthetic review",
  });
  f.set("decision", "free");
  assert.throws(() => parseSeatReviewForm(f));
});
