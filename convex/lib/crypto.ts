/**
 * Bidirectional HMAC-SHA256 webhook signing and verification using the
 * standard Web Crypto API (compatible with Convex V8 isolates & Node.js 20+).
 *
 * Canonical string signed:
 *   `${timestamp}.${method.toUpperCase()}.${path}.${body}`
 *
 * Signature header format:
 *   `v1=<64-char-lowercase-hex>`
 */

export const SIGNATURE_HEADER = "x-lendloop-signature";
export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const IDEMPOTENCY_HEADER = "x-lendloop-idempotency-key";

export const DEFAULT_MAX_SKEW_SECONDS = 300; // 5 minutes replay protection window

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Constant-time string comparison to avoid timing side-channel leaks.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function buildCanonicalPayload(params: {
  timestamp: string;
  method: string;
  path: string;
  body: string;
}): string {
  return `${params.timestamp}.${params.method.toUpperCase()}.${params.path}.${params.body}`;
}

export async function signWebhookPayload(params: {
  secret: string;
  timestamp: string;
  method: string;
  path: string;
  body: string;
}): Promise<string> {
  if (!params.secret) {
    throw new Error("Webhook HMAC secret is not configured");
  }

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(params.secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const canonical = buildCanonicalPayload(params);
  const signatureBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(canonical)
  );
  return `v1=${bytesToHex(new Uint8Array(signatureBuffer))}`;
}

export type SignatureVerificationResult =
  | { ok: true }
  | { ok: false; reason: string };

export async function verifyWebhookSignature(params: {
  secret: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  method: string;
  path: string;
  body: string;
  nowMs?: number;
  maxSkewSeconds?: number;
}): Promise<SignatureVerificationResult> {
  if (!params.secret) {
    return { ok: false, reason: "Server HMAC secret is not configured" };
  }

  if (!params.timestampHeader || !params.signatureHeader) {
    return { ok: false, reason: "Missing signature or timestamp headers" };
  }

  if (!/^\d+$/.test(params.timestampHeader)) {
    return { ok: false, reason: "Invalid timestamp format" };
  }

  const timestampSec = Number.parseInt(params.timestampHeader, 10);
  const nowSec = Math.floor((params.nowMs ?? Date.now()) / 1000);
  const maxSkew = params.maxSkewSeconds ?? DEFAULT_MAX_SKEW_SECONDS;

  if (Math.abs(nowSec - timestampSec) > maxSkew) {
    return { ok: false, reason: "Request timestamp outside allowed skew window" };
  }

  if (!/^v1=[0-9a-f]{64}$/.test(params.signatureHeader)) {
    return { ok: false, reason: "Malformed signature header" };
  }

  const expected = await signWebhookPayload({
    secret: params.secret,
    timestamp: params.timestampHeader,
    method: params.method,
    path: params.path,
    body: params.body,
  });

  if (!constantTimeEqual(expected, params.signatureHeader)) {
    return { ok: false, reason: "Signature mismatch" };
  }

  return { ok: true };
}
