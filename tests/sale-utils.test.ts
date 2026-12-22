import { test } from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { encodeQrMatrix } from "../admin-web/qr-encoder.ts";
import {
  buildEnrollmentReferenceCode,
  canTransitionEnrollment,
  isValidImeiLuhn,
  normalizeIndianPhone,
  parseDeviceScanPayload,
} from "../admin-web/sale-utils.ts";

function decodeMatrixWithJsQr(matrix: boolean[][]): string {
  const quiet = 4;
  const scale = 4;
  const modules = matrix.length + quiet * 2;
  const side = modules * scale;
  const rgba = new Uint8ClampedArray(side * side * 4);
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const mr = Math.floor(y / scale) - quiet;
      const mc = Math.floor(x / scale) - quiet;
      const dark =
        mr >= 0 &&
        mr < matrix.length &&
        mc >= 0 &&
        mc < matrix.length &&
        matrix[mr][mc];
      const v = dark ? 0 : 255;
      const idx = (y * side + x) * 4;
      rgba[idx] = v;
      rgba[idx + 1] = v;
      rgba[idx + 2] = v;
      rgba[idx + 3] = 255;
    }
  }
  const decoded = jsQR(rgba, side, side, { inversionAttempts: "dontInvert" });
  assert.ok(decoded, `jsQR failed to decode matrix of size ${matrix.length}`);
  return decoded.data;
}

test("normalizeIndianPhone strips +91, 0091, leading 0, and separators", () => {
  assert.equal(normalizeIndianPhone("9876543210"), "9876543210");
  assert.equal(normalizeIndianPhone("+91 98765-43210"), "9876543210");
  assert.equal(normalizeIndianPhone("0091 98765 43210"), "9876543210");
  assert.equal(normalizeIndianPhone("09876543210"), "9876543210");
  assert.equal(normalizeIndianPhone("091-98765-43210"), "9876543210");
  assert.equal(normalizeIndianPhone("12345"), "");
  assert.equal(normalizeIndianPhone("987654321012345"), "");
});

test("isValidImeiLuhn validates 15-digit IMEI checksums", () => {
  assert.equal(isValidImeiLuhn("490154203237518"), true);
  assert.equal(isValidImeiLuhn("356938035643809"), true);
  assert.equal(isValidImeiLuhn("490154203237519"), false);
  assert.equal(isValidImeiLuhn("49015420323751"), false);
  assert.equal(isValidImeiLuhn("49015420323751A"), false);
});

test("parseDeviceScanPayload supports EMIGuard QR, JSON, kv, IMEI, and serial", () => {
  const ref = "00000000-0000-4000-8000-000000000333";
  assert.deepEqual(parseDeviceScanPayload("EMIGUARD:REG:1:" + ref), {
    registrationRef: ref,
  });

  assert.deepEqual(
    parseDeviceScanPayload(
      JSON.stringify({
        brand: "Samsung",
        model: "Galaxy A55",
        serial: "r58x12345ab",
        imei1: "490154203237518",
        imei2: "356938035643809",
      }),
    ),
    {
      brand: "Samsung",
      model: "Galaxy A55",
      serial: "R58X12345AB",
      imei1: "490154203237518",
      imei2: "356938035643809",
    },
  );

  assert.deepEqual(
    parseDeviceScanPayload(
      "brand:OnePlus;model:Nord 4;sn:opn4-9988;imei1:490154203237518",
    ),
    {
      brand: "OnePlus",
      model: "Nord 4",
      serial: "OPN4-9988",
      imei1: "490154203237518",
    },
  );

  assert.deepEqual(parseDeviceScanPayload("490154203237518"), {
    imei1: "490154203237518",
  });
  assert.deepEqual(parseDeviceScanPayload("sn-abc-12345"), {
    serial: "SN-ABC-12345",
  });
});

test("enrollment status transitions enforce retry path and prevent verified regression", () => {
  assert.equal(canTransitionEnrollment("pending_scan", "qr_generated"), true);
  assert.equal(canTransitionEnrollment("qr_generated", "device_enrolled"), true);
  assert.equal(canTransitionEnrollment("qr_generated", "verified"), true);
  assert.equal(
    canTransitionEnrollment("qr_generated", "failed_or_skipped_with_reason"),
    true,
  );
  assert.equal(
    canTransitionEnrollment("failed_or_skipped_with_reason", "qr_generated"),
    true,
  );
  assert.equal(canTransitionEnrollment("verified", "pending_scan"), false);
  assert.equal(canTransitionEnrollment("verified", "qr_generated"), false);
});

test("encodeQrMatrix round-trips cleanly via jsQR across Versions 1 through 10", () => {
  const samples = [
    "HELLO", // v1 (5 bytes)
    buildEnrollmentReferenceCode("a1b2c3d4-5678"), // v2/v3 (~30 bytes)
    "EMIGUARD:ENROLL:1:00000000-0000-4000-8000-000000000333", // v3/v4 (54 bytes)
    "https://manishsing-dev.github.io/EMI/?enroll=00000000-0000-4000-8000-000000000333&src=ad_hoc_sale", // v5 (94 bytes)
    "X".repeat(120), // v6 (2 RS blocks)
    "EMIGUARD-" + "0123456789ABCDEF".repeat(9), // v7/v8 (153 bytes, 2 RS blocks)
    "B".repeat(210), // v9 (2 RS blocks)
    "C".repeat(250), // v10 (4 RS blocks)
  ];
  for (const sample of samples) {
    const matrix = encodeQrMatrix(sample);
    const decoded = decodeMatrixWithJsQr(matrix);
    assert.equal(decoded, sample);
  }
  assert.throws(() => encodeQrMatrix("Z".repeat(300)), /too long/);
});
