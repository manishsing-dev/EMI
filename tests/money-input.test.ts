import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHundredths } from "../admin-web/src/shared/lib/money-input.ts";

test("monetary inputs convert decimal strings to exact units", () => {
  for (const [input, expected] of [
    ["0.01", 1],
    ["1.15", 115],
    ["12.5", 1250],
    ["20000", 2000000],
  ] as const) {
    assert.equal(parseHundredths(input), expected);
  }
  for (const input of ["", "-1", "1.001", "1e3", "9007199254740992"]) {
    assert.throws(() => parseHundredths(input));
  }
});
