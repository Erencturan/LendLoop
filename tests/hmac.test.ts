import { describe, expect, it } from "vitest";
import { signPayload, verifyHmacSignature } from "../convex/lib/hmac";

const TEST_SECRET = "test-hmac-secret-not-for-prod-1234567890";

describe("Bidirectional HMAC-SHA256 signing & verification", () => {
  it("accepts a valid signature within the replay window", async () => {
    const rawBody = JSON.stringify({ loanId: "loan_123", status: "approved" });
    const now = 1_750_000_000;
    const { timestamp, signature } = await signPayload(rawBody, TEST_SECRET, now);

    const res = await verifyHmacSignature({
      rawBody,
      timestampHeader: timestamp,
      signatureHeader: signature,
      secret: TEST_SECRET,
      nowSeconds: now + 30,
    });
    expect(res).toEqual({ valid: true });
  });

  it("rejects a tampered body", async () => {
    const rawBody = JSON.stringify({ loanId: "loan_123", status: "approved" });
    const now = 1_750_000_000;
    const { timestamp, signature } = await signPayload(rawBody, TEST_SECRET, now);

    const res = await verifyHmacSignature({
      rawBody: JSON.stringify({ loanId: "loan_123", status: "returned" }),
      timestampHeader: timestamp,
      signatureHeader: signature,
      secret: TEST_SECRET,
      nowSeconds: now,
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toBe("Signature mismatch");
  });

  it("rejects a wrong secret", async () => {
    const rawBody = "";
    const now = 1_750_000_000;
    const { timestamp, signature } = await signPayload(rawBody, TEST_SECRET, now);

    const res = await verifyHmacSignature({
      rawBody,
      timestampHeader: timestamp,
      signatureHeader: signature,
      secret: "test-different-secret-not-for-prod",
      nowSeconds: now,
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toBe("Signature mismatch");
  });

  it("rejects stale timestamps older than 5 minutes", async () => {
    const rawBody = "{}";
    const now = 1_750_000_000;
    const { timestamp, signature } = await signPayload(rawBody, TEST_SECRET, now - 301);

    const res = await verifyHmacSignature({
      rawBody,
      timestampHeader: timestamp,
      signatureHeader: signature,
      secret: TEST_SECRET,
      nowSeconds: now,
    });
    expect(res.valid).toBe(false);
    expect(res.reason).toContain("replay window");
  });

  it("rejects far-future timestamps ahead by more than 5 minutes", async () => {
    const rawBody = "{}";
    const now = 1_750_000_000;
    const { timestamp, signature } = await signPayload(rawBody, TEST_SECRET, now + 305);

    const res = await verifyHmacSignature({
      rawBody,
      timestampHeader: timestamp,
      signatureHeader: signature,
      secret: TEST_SECRET,
      nowSeconds: now,
    });
    expect(res.valid).toBe(false);
  });

  it("rejects missing or malformed headers", async () => {
    const missing = await verifyHmacSignature({
      rawBody: "",
      timestampHeader: null,
      signatureHeader: null,
      secret: TEST_SECRET,
    });
    expect(missing.valid).toBe(false);

    const badTs = await verifyHmacSignature({
      rawBody: "",
      timestampHeader: "not-a-timestamp",
      signatureHeader: "sha256=" + "a".repeat(64),
      secret: TEST_SECRET,
    });
    expect(badTs.valid).toBe(false);

    const badSig = await verifyHmacSignature({
      rawBody: "",
      timestampHeader: String(Math.floor(Date.now() / 1000)),
      signatureHeader: "md5=deadbeef",
      secret: TEST_SECRET,
    });
    expect(badSig.valid).toBe(false);
  });
});
