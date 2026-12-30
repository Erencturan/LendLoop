import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "../convex/schema";
import { api } from "../convex/_generated/api";
import {
  HMAC_SIGNATURE_HEADER,
  HMAC_TIMESTAMP_HEADER,
  signPayload,
} from "../convex/lib/hmac";

const modules = import.meta.glob("../convex/**/*.*s");
const TEST_SECRET = "test-http-hmac-secret-not-for-prod-abcdef";

describe("Convex HTTP Endpoints for n8n (/api/n8n/*)", () => {
  const originalSecret = process.env.N8N_SHARED_SECRET;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));
    process.env.N8N_SHARED_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.useRealTimers();
    if (originalSecret === undefined) {
      delete process.env.N8N_SHARED_SECRET;
    } else {
      process.env.N8N_SHARED_SECRET = originalSecret;
    }
  });

  it("GET /api/n8n/overdue-loans ignores ?today= override, verifies HMAC, and excludes loans already reminded today", async () => {
    const t = convexTest(schema, modules);
    const alice = t.withIdentity({
      subject: "owner_1",
      name: "Alice",
      email: "alice@example.com",
    });
    const bob = t.withIdentity({
      subject: "borrower_1",
      name: "Bob",
      email: "bob@example.com",
    });

    await alice.mutation(api.users.syncCurrentUser, {});
    await bob.mutation(api.users.syncCurrentUser, {});

    const overdueToolId = await alice.mutation(api.tools.create, {
      name: "Tile Cutter",
      category: "power_tools",
      condition: "good",
      description: "Manual porcelain tile cutter",
    });
    const futureToolId = await alice.mutation(api.tools.create, {
      name: "Pruning Shears",
      category: "garden",
      condition: "like_new",
      description: "Sharp bypass shears",
    });

    // Created on 2026-12-20 (valid future/today dates)
    const overdueLoanId = await bob.mutation(api.requests.create, {
      toolId: overdueToolId,
      startDate: "2026-12-20",
      endDate: "2026-12-25",
    });
    await alice.mutation(api.requests.approve, { requestId: overdueLoanId });

    const futureLoanId = await bob.mutation(api.requests.create, {
      toolId: futureToolId,
      startDate: "2026-12-28",
      endDate: "2027-01-05",
    });
    await alice.mutation(api.requests.approve, { requestId: futureLoanId });

    // Advance server clock to 2026-12-30
    vi.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));

    const unauthRes = await t.fetch("/api/n8n/overdue-loans", { method: "GET" });
    expect(unauthRes.status).toBe(401);

    // L1: Attempting to pass ?today=2099-01-01 must be ignored; only the genuinely overdue loan returns
    const { timestamp, signature } = await signPayload("", TEST_SECRET);
    const res = await t.fetch("/api/n8n/overdue-loans?today=2099-01-01", {
      method: "GET",
      headers: {
        [HMAC_TIMESTAMP_HEADER]: timestamp,
        [HMAC_SIGNATURE_HEADER]: signature,
      },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      count: number;
      loans: Array<Record<string, unknown>>;
    };
    expect(data.count).toBe(1);
    expect(data.loans[0]).toEqual({
      loanId: overdueLoanId,
      toolName: "Tile Cutter",
      borrowerName: "Bob",
      borrowerEmail: "bob@example.com",
      dueDate: "2026-12-25",
      daysOverdue: 5,
    });

    // Record a "sent" reminder for today
    const wbBody = JSON.stringify({
      loanId: overdueLoanId,
      idempotencyKey: `overdue-reminder:${overdueLoanId}:2026-12-30`,
      status: "sent",
      channel: "n8n",
      summary: "Overdue reminder sent",
    });
    const wbSig = await signPayload(wbBody, TEST_SECRET);
    const wbRes = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: wbSig.timestamp,
        [HMAC_SIGNATURE_HEADER]: wbSig.signature,
      },
      body: wbBody,
    });
    expect(wbRes.status).toBe(200);

    // L2: Re-fetching overdue loans on the same day excludes the already-reminded loan
    const sigAgain = await signPayload("", TEST_SECRET);
    const resAgain = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: {
        [HMAC_TIMESTAMP_HEADER]: sigAgain.timestamp,
        [HMAC_SIGNATURE_HEADER]: sigAgain.signature,
      },
    });
    const dataAgain = (await resAgain.json()) as { count: number; loans: unknown[] };
    expect(dataAgain.count).toBe(0);
  });

  it("POST /api/n8n/reminder-status enforces 16KB cap, approved status, field lengths, loanId binding, and idempotency", async () => {
    const t = convexTest(schema, modules);
    const alice = t.withIdentity({
      subject: "owner_2",
      name: "Alice",
      email: "alice@example.com",
    });
    const bob = t.withIdentity({
      subject: "borrower_2",
      name: "Bob",
      email: "bob@example.com",
    });

    await alice.mutation(api.users.syncCurrentUser, {});
    await bob.mutation(api.users.syncCurrentUser, {});

    const tool1 = await alice.mutation(api.tools.create, {
      name: "Torque Wrench",
      category: "automotive",
      condition: "good",
      description: "1/2-inch drive torque wrench",
    });
    const tool2 = await alice.mutation(api.tools.create, {
      name: "Floor Jack",
      category: "automotive",
      condition: "good",
      description: "3-ton hydraulic jack",
    });

    const loan1 = await bob.mutation(api.requests.create, {
      toolId: tool1,
      startDate: "2026-12-20",
      endDate: "2026-12-22",
    });
    const pendingLoan = await bob.mutation(api.requests.create, {
      toolId: tool2,
      startDate: "2026-12-20",
      endDate: "2026-12-22",
    });
    await alice.mutation(api.requests.approve, { requestId: loan1 });

    vi.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));

    // L4: > 16 KB body returns 413
    const hugeBody = JSON.stringify({
      loanId: loan1,
      idempotencyKey: "key-huge",
      status: "sent",
      summary: "x".repeat(20_000),
    });
    const hugeSig = await signPayload(hugeBody, TEST_SECRET);
    const hugeRes = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: hugeSig.timestamp,
        [HMAC_SIGNATURE_HEADER]: hugeSig.signature,
      },
      body: hugeBody,
    });
    expect(hugeRes.status).toBe(413);

    // L3: Pending (non-approved) loan rejected
    const pendingBody = JSON.stringify({
      loanId: pendingLoan,
      idempotencyKey: `overdue-reminder:${pendingLoan}:2026-12-30`,
      status: "sent",
    });
    const pendingSig = await signPayload(pendingBody, TEST_SECRET);
    const pendingRes = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: pendingSig.timestamp,
        [HMAC_SIGNATURE_HEADER]: pendingSig.signature,
      },
      body: pendingBody,
    });
    expect(pendingRes.status).toBe(400);

    // L3: Excessively long summary (> 500 chars) rejected
    const longSummaryBody = JSON.stringify({
      loanId: loan1,
      idempotencyKey: "key-long-summary",
      status: "sent",
      summary: "a".repeat(501),
    });
    const longSig = await signPayload(longSummaryBody, TEST_SECRET);
    const longRes = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: longSig.timestamp,
        [HMAC_SIGNATURE_HEADER]: longSig.signature,
      },
      body: longSummaryBody,
    });
    expect(longRes.status).toBe(400);

    // Valid write-back
    const sharedKey = `overdue-reminder:${loan1}:2026-12-30`;
    const bodyObj = {
      loanId: loan1,
      idempotencyKey: sharedKey,
      status: "sent",
      channel: "n8n",
      summary: "Overdue reminder sent for Torque Wrench (8d overdue)",
    };
    const rawBody = JSON.stringify(bodyObj);

    const sig1 = await signPayload(rawBody, TEST_SECRET);
    const res1 = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: sig1.timestamp,
        [HMAC_SIGNATURE_HEADER]: sig1.signature,
      },
      body: rawBody,
    });
    expect(res1.status).toBe(200);
    const json1 = (await res1.json()) as { ok: boolean; deduplicated: boolean; eventId: string };
    expect(json1.deduplicated).toBe(false);

    // Same idempotencyKey + same loanId -> deduplicated
    const sig2 = await signPayload(rawBody, TEST_SECRET);
    const res2 = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: sig2.timestamp,
        [HMAC_SIGNATURE_HEADER]: sig2.signature,
      },
      body: rawBody,
    });
    const json2 = (await res2.json()) as { ok: boolean; deduplicated: boolean; eventId: string };
    expect(json2.deduplicated).toBe(true);
    expect(json2.eventId).toBe(json1.eventId);

    // L3: Same idempotencyKey with a DIFFERENT approved loanId must be rejected
    await alice.mutation(api.requests.approve, { requestId: pendingLoan });
    const mismatchBody = JSON.stringify({
      loanId: pendingLoan,
      idempotencyKey: sharedKey,
      status: "sent",
    });
    const mismatchSig = await signPayload(mismatchBody, TEST_SECRET);
    const mismatchRes = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: mismatchSig.timestamp,
        [HMAC_SIGNATURE_HEADER]: mismatchSig.signature,
      },
      body: mismatchBody,
    });
    expect(mismatchRes.status).toBe(400);

    // Automation activity surfaced on borrower's loan
    const bobLoans = await bob.query(api.requests.listMine, {});
    const matchedLoan = bobLoans.find((l) => l._id === loan1);
    expect(matchedLoan?.automationEvents).toHaveLength(1);
    expect(matchedLoan?.automationEvents[0].eventType).toBe("overdue_reminder_sent");
  });
});
