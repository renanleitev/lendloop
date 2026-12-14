import { describe, expect, it } from "vitest";
import {
  constantTimeEqual,
  signWebhookPayload,
  verifyWebhookSignature,
} from "@convex/lib/crypto";

const TEST_SECRET = "a".repeat(64);

describe("HMAC webhook signing & verification", () => {
  it("signs and verifies a valid POST payload", async () => {
    const nowMs = 1_750_000_000_000;
    const timestamp = String(Math.floor(nowMs / 1000));
    const body = JSON.stringify({ eventId: "evt_1", status: "approved" });

    const signature = await signWebhookPayload({
      secret: TEST_SECRET,
      timestamp,
      method: "POST",
      path: "/webhook/lendloop-request-event",
      body,
    });

    expect(signature).toMatch(/^v1=[0-9a-f]{64}$/);

    const result = await verifyWebhookSignature({
      secret: TEST_SECRET,
      timestampHeader: timestamp,
      signatureHeader: signature,
      method: "POST",
      path: "/webhook/lendloop-request-event",
      body,
      nowMs,
    });

    expect(result).toEqual({ ok: true });
  });

  it("rejects tampered payloads", async () => {
    const nowMs = 1_750_000_000_000;
    const timestamp = String(Math.floor(nowMs / 1000));
    const body = JSON.stringify({ loanId: "loan_1", status: "sent" });

    const signature = await signWebhookPayload({
      secret: TEST_SECRET,
      timestamp,
      method: "POST",
      path: "/api/automation/reminder-status",
      body,
    });

    const tampered = await verifyWebhookSignature({
      secret: TEST_SECRET,
      timestampHeader: timestamp,
      signatureHeader: signature,
      method: "POST",
      path: "/api/automation/reminder-status",
      body: JSON.stringify({ loanId: "loan_1", status: "failed" }),
      nowMs,
    });

    expect(tampered.ok).toBe(false);
  });

  it("rejects wrong HTTP method or path", async () => {
    const nowMs = 1_750_000_000_000;
    const timestamp = String(Math.floor(nowMs / 1000));

    const signature = await signWebhookPayload({
      secret: TEST_SECRET,
      timestamp,
      method: "GET",
      path: "/api/automation/overdue-loans",
      body: "",
    });

    const wrongPath = await verifyWebhookSignature({
      secret: TEST_SECRET,
      timestampHeader: timestamp,
      signatureHeader: signature,
      method: "GET",
      path: "/api/automation/other",
      body: "",
      nowMs,
    });
    expect(wrongPath.ok).toBe(false);

    const wrongMethod = await verifyWebhookSignature({
      secret: TEST_SECRET,
      timestampHeader: timestamp,
      signatureHeader: signature,
      method: "POST",
      path: "/api/automation/overdue-loans",
      body: "",
      nowMs,
    });
    expect(wrongMethod.ok).toBe(false);
  });

  it("rejects stale timestamps outside the 5-minute replay window", async () => {
    const nowMs = 1_750_000_000_000;
    const staleTimestamp = String(Math.floor(nowMs / 1000) - 301);

    const signature = await signWebhookPayload({
      secret: TEST_SECRET,
      timestamp: staleTimestamp,
      method: "GET",
      path: "/api/automation/overdue-loans",
      body: "",
    });

    const result = await verifyWebhookSignature({
      secret: TEST_SECRET,
      timestampHeader: staleTimestamp,
      signatureHeader: signature,
      method: "GET",
      path: "/api/automation/overdue-loans",
      body: "",
      nowMs,
    });

    expect(result).toEqual({
      ok: false,
      reason: "Request timestamp outside allowed skew window",
    });
  });

  it("rejects missing or malformed headers", async () => {
    const missing = await verifyWebhookSignature({
      secret: TEST_SECRET,
      timestampHeader: null,
      signatureHeader: null,
      method: "GET",
      path: "/api/automation/overdue-loans",
      body: "",
    });
    expect(missing.ok).toBe(false);

    const malformed = await verifyWebhookSignature({
      secret: TEST_SECRET,
      timestampHeader: String(Math.floor(Date.now() / 1000)),
      signatureHeader: "not-a-valid-sig",
      method: "GET",
      path: "/api/automation/overdue-loans",
      body: "",
    });
    expect(malformed.ok).toBe(false);
  });

  it("compares strings in constant time", () => {
    expect(constantTimeEqual("abc123", "abc123")).toBe(true);
    expect(constantTimeEqual("abc123", "abc124")).toBe(false);
    expect(constantTimeEqual("abc123", "abc12")).toBe(false);
  });
});
