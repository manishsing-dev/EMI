import {readFileSync} from "node:fs";
import {ownerUpiUri} from "../admin-web/src/shared/lib/upi.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import jsQR from "jsqr";
import { encodeQrMatrix } from "../admin-web/src/shared/lib/qr-encoder.ts";
import {
  customerInvitationPayload,
  paymentGuidance,
  deriveFinancialState,
  buildCustomerLinkUrl,
  buildEnrollmentReferenceCode,
  buildProvisioningPayload,
  canTransitionEnrollment,
  isValidApiBaseUrl,
  isValidApkSha256,
  isValidHttpsUrl,
  isValidImeiLuhn,
  normalizeIndianPhone,
  parseDeviceScanPayload,
  parseQrPayloadKind,
} from "../admin-web/src/shared/lib/sale-utils.ts";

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

test("website customer QR matches the Android ZXing fixture", () => {
  const payload = customerInvitationPayload("ab".repeat(32));
  const matrix = encodeQrMatrix(payload);
  const fixture = readFileSync("android-app/src/test/resources/website-invitation.txt", "utf8").trim().split(/\r?\n/);
  assert.deepEqual(matrix.map(row => row.map(Number).join("")), fixture);
  assert.equal(decodeMatrixWithJsQr(matrix), payload);
  assert.equal(parseQrPayloadKind(payload), "customer_app_invitation");
  assert.throws(() => customerInvitationPayload("00000000-0000-0000-0000-000000000000"));
});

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

test("buildProvisioningPayload validates HTTPS URLs and 43-char Base64URL checksum", () => {
  const checksum = "c5L1YX_BBlMNYdYhTjp234OvLya4WqV40RCRwBec_7w";
  assert.equal(isValidHttpsUrl("https://downloads.example.com/EMIGuard.apk"), true);
  assert.equal(isValidHttpsUrl("http://downloads.example.com/EMIGuard.apk"), false);
  assert.equal(isValidApiBaseUrl("https://proj.supabase.co"), true);
  assert.equal(isValidApkSha256(checksum), true);
  assert.equal(isValidApkSha256("short"), false);

  const payload = buildProvisioningPayload({
    apkDownloadUrl: "https://downloads.example.com/EMIGuard.apk",
    apkSha256: checksum,
    apiBaseUrl: "https://proj.supabase.co/",
    loanId: "00000000-0000-4000-8000-000000000042",
    enrollmentToken: "tok_test_1234567890",
    enrollmentReference: "ENROLL-ABC123",
  });
  assert.ok(payload);
  assert.equal(
    (payload["android.app.extra.PROVISIONING_ADMIN_EXTRAS_BUNDLE"] as Record<string, string>)
      .api_base_url,
    "https://proj.supabase.co",
  );
  assert.equal(
    buildProvisioningPayload({
      apkDownloadUrl: "http://insecure.example/a.apk",
      apkSha256: checksum,
      apiBaseUrl: "https://proj.supabase.co",
    }),
    null,
  );
});

test("encodeQrMatrix round-trips cleanly via jsQR across Versions 1 through 18 (incl. Android Enterprise JSON)", () => {
  const provJson = JSON.stringify(
    buildProvisioningPayload({
      apkDownloadUrl: "https://downloads.example.com/releases/EMIGuard-signed.apk",
      apkSha256: "c5L1YX_BBlMNYdYhTjp234OvLya4WqV40RCRwBec_7w",
      apiBaseUrl: "https://zemqoiraiiuchmfukirf.supabase.co",
      loanId: "00000000-0000-4000-8000-000000000042",
      enrollmentToken: "a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2",
      enrollmentReference: "ENROLL-ABC12345",
    }),
  );
  const samples = [
    ownerUpiUri("shop@bank","Shivam & Co")!,
    "HELLO", // v1
    buildEnrollmentReferenceCode("a1b2c3d4-5678"), // v2/v3
    "EMIGUARD:ENROLL:1:00000000-0000-4000-8000-000000000333", // v3/v4
    "https://manishsing-dev.github.io/EMI/?enroll=00000000-0000-4000-8000-000000000333&src=ad_hoc_sale", // v5
    "X".repeat(120), // v6
    "EMIGUARD-" + "0123456789ABCDEF".repeat(9), // v7/v8
    "B".repeat(210), // v9
    "C".repeat(250), // v10
    "D".repeat(380), // v13
    provJson, // v14..v16 full Android Enterprise provisioning JSON
    "E".repeat(660), // v18 (6 RS blocks)
  ];
  for (const sample of samples) {
    const matrix = encodeQrMatrix(sample);
    const decoded = decodeMatrixWithJsQr(matrix);
    assert.equal(decoded, sample);
  }
  assert.throws(() => encodeQrMatrix("Z".repeat(900)), /too long/);
});

test("parseQrPayloadKind & buildCustomerLinkUrl strictly separate all QR payload formats (EMIA-032)", () => {
  assert.equal(
    parseQrPayloadKind(buildEnrollmentReferenceCode("ENROLL-ABC123")),
    "internal_enrollment_reference",
  );
  assert.equal(
    parseQrPayloadKind("EMIGUARD:REG:1:10000000-0000-4000-8000-000000000001"),
    "device_registration_reference",
  );
  const link = buildCustomerLinkUrl("https://manishsing-dev.github.io", "/EMI/", "loan-42", "tok-secret-1");
  assert.equal(link, "https://manishsing-dev.github.io/EMI/customer-web/#loan=loan-42&token=tok-secret-1");
  assert.ok(!link.includes("?loan=") && !link.includes("?token="));
  assert.equal(parseQrPayloadKind(link), "customer_account_link");
  // Round-trip encode/decode the actual customer link QR with jsQR
  assert.equal(decodeMatrixWithJsQr(encodeQrMatrix(link)), link);
  const prov = JSON.stringify(
    buildProvisioningPayload({
      apkDownloadUrl: "https://downloads.example.com/EMIGuard.apk",
      apkSha256: "c5L1YX_BBlMNYdYhTjp234OvLya4WqV40RCRwBec_7w",
      apiBaseUrl: "https://proj.supabase.co",
    }),
  );
  assert.equal(parseQrPayloadKind(prov), "managed_test_provisioning");
  assert.equal(parseQrPayloadKind("unknown-qr-data"), "unknown");
});

test("owner QR contains no loan, customer or amount and rejects recipient injection",()=>{
 assert.equal(ownerUpiUri(" shop@bank ","Shivam & Co"),"upi://pay?pa=shop%40bank&pn=Shivam%20%26%20Co&cu=INR");
 for(const id of ["","shop","shop@bank&am=1","a@@b","shop@bank?pa=other"])assert.equal(ownerUpiUri(id,"Shop"),null);
});

test("payment guidance keeps holds, corrections and unverified balances distinct from settlement", () => {
  const today="2026-12-23";
  const loan={balance:40, plan:[{day:today, amount:100,remaining:40}]};
  assert.equal(deriveFinancialState({}),"unknown");
  assert.equal(paymentGuidance(loan,today),"Part paid · Due today");
  assert.equal(paymentGuidance(loan,"2026-12-22"),"Part paid · Upcoming EMI");
  assert.match(paymentGuidance(loan,"2026-12-24"),/Reminders/);
  assert.match(paymentGuidance(loan,"2027-01-22"),/Review/);
  assert.match(paymentGuidance({...loan,graceUntil:"2026-12-25"},"2026-12-24"),/Grace/);
  for(const flags of [{onHold:true},{administrativeHold:true},{incorrectAgreement:true},{voided_at:today},{cancelled_at:today}])
    assert.match(paymentGuidance({...loan,...flags},today),/restoration/);
  assert.match(paymentGuidance({...loan,balance:0},today),/mismatch/);
  assert.match(paymentGuidance({balance:0,plan:[{day:today,amount:100,remaining:0}]},today),/Settled/);
});
