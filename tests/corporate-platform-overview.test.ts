import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parsePlatformCompanies,
  parsePlatformMetrics,
} from "../admin-web/src/modules/corporate/lib/platform-overview.ts";

const metrics = {
  registered_companies: 55,
  active_companies: 52,
  suspended_companies: 1,
  pending_applications: 2,
  allocated_seats: 150,
  enrolled_devices: 30,
  reserved_seats: 4,
  upcoming_expirations: 2,
};
const row = (n: number) => ({
  company_id: "10000000-0000-4000-8000-" + String(n).padStart(12, "0"),
  name: "Synthetic " + n,
  state: "active",
});

test("platform metrics reject lossy, absent and inconsistent counts and omit unapproved fields", () => {
  assert.deepEqual(
    parsePlatformMetrics({ ...metrics, private: "OMIT" }),
    metrics,
  );
  for (const bad of [
    null,
    {},
    { ...metrics, allocated_seats: "150" },
    { ...metrics, allocated_seats: NaN },
    { ...metrics, pending_applications: -1 },
    { ...metrics, active_companies: 55 },
    { ...metrics, enrolled_devices: 1.5 },
    { ...metrics, upcoming_expirations: Number.MAX_SAFE_INTEGER + 1 },
  ])
    assert.throws(() => parsePlatformMetrics(bad));
});
test("platform directory rejects duplicate, misordered, stale and oversized pages with explicit empty", () => {
  const first = Array.from({ length: 50 }, (_, i) => row(i + 1));
  assert.deepEqual(parsePlatformCompanies(first, null), first);
  assert.deepEqual(
    parsePlatformCompanies(
      [{ ...row(51), private: "OMIT" }],
      row(50).company_id,
    ),
    [row(51)],
  );
  assert.deepEqual(parsePlatformCompanies([], row(55).company_id), []);
  for (const bad of [
    null,
    [row(1), row(1)],
    [row(2), row(1)],
    [{ ...row(1), state: "blocked" }],
    [{ ...row(1), name: "" }],
    [{ ...row(1), company_id: "wrong" }],
    Array.from({ length: 51 }, (_, i) => row(i + 1)),
  ])
    assert.throws(() => parsePlatformCompanies(bad, null));
  assert.throws(() => parsePlatformCompanies([row(50)], row(50).company_id));
});
