/**
 * Bidirectional HMAC-SHA256 signing & verification using Web Crypto API.
 * Canonical signing string: `${timestamp}.${rawBody}`
 * Header format:
 *   X-LendLoop-Timestamp: <unix epoch seconds>
 *   X-LendLoop-Signature: sha256=<lowercase hex>
 */

export const HMAC_TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const HMAC_SIGNATURE_HEADER = "x-lendloop-signature";
export const HMAC_EVENT_ID_HEADER = "x-lendloop-event-id";

/** Default replay window: +/- 5 minutes (300 seconds). */
export const DEFAULT_MAX_SKEW_SECONDS = 300;

const encoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length === 0 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Constant-time comparison of two equal-length byte arrays.
 */
export function timingSafeEqualBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function computeHmacBytes(secret: string, message: string): Promise<Uint8Array> {
  if (!secret || secret.trim().length === 0) {
    throw new Error("HMAC secret must not be empty");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return new Uint8Array(sigBuffer);
}

/**
 * Signs a payload with HMAC-SHA256 using the canonical string `${timestamp}.${rawBody}`.
 */
export async function signPayload(
  rawBody: string,
  secret: string,
  timestampSeconds: number = Math.floor(Date.now() / 1000)
): Promise<{ timestamp: string; signature: string }> {
  const timestamp = String(timestampSeconds);
  const canonical = `${timestamp}.${rawBody}`;
  const digest = await computeHmacBytes(secret, canonical);
  return {
    timestamp,
    signature: `sha256=${bytesToHex(digest)}`,
  };
}

export interface VerifyHmacResult {
  valid: boolean;
  reason?: string;
}

/**
 * Verifies an incoming HMAC-SHA256 signature and timestamp freshness.
 */
export async function verifyHmacSignature(params: {
  rawBody: string;
  timestampHeader: string | null;
  signatureHeader: string | null;
  secret: string;
  nowSeconds?: number;
  maxSkewSeconds?: number;
}): Promise<VerifyHmacResult> {
  const {
    rawBody,
    timestampHeader,
    signatureHeader,
    secret,
    nowSeconds = Math.floor(Date.now() / 1000),
    maxSkewSeconds = DEFAULT_MAX_SKEW_SECONDS,
  } = params;

  if (!secret || secret.trim().length === 0) {
    return { valid: false, reason: "Server HMAC secret not configured" };
  }
  if (!timestampHeader || !signatureHeader) {
    return { valid: false, reason: "Missing HMAC headers" };
  }
  if (!/^\d+$/.test(timestampHeader.trim())) {
    return { valid: false, reason: "Invalid timestamp format" };
  }

  const parsedTs = Number(timestampHeader.trim());
  if (!Number.isSafeInteger(parsedTs)) {
    return { valid: false, reason: "Invalid timestamp value" };
  }

  if (Math.abs(nowSeconds - parsedTs) > maxSkewSeconds) {
    return { valid: false, reason: "Timestamp outside allowed replay window" };
  }

  const normalizedSig = signatureHeader.trim();
  if (!normalizedSig.startsWith("sha256=")) {
    return { valid: false, reason: "Unsupported signature format" };
  }

  const providedBytes = hexToBytes(normalizedSig.slice("sha256=".length));
  if (!providedBytes || providedBytes.length !== 32) {
    return { valid: false, reason: "Malformed signature digest" };
  }

  const canonical = `${timestampHeader.trim()}.${rawBody}`;
  const expectedBytes = await computeHmacBytes(secret, canonical);

  if (!timingSafeEqualBytes(expectedBytes, providedBytes)) {
    return { valid: false, reason: "Signature mismatch" };
  }

  return { valid: true };
}
