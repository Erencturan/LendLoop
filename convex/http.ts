import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  HMAC_SIGNATURE_HEADER,
  HMAC_TIMESTAMP_HEADER,
  verifyHmacSignature,
} from "./lib/hmac";

const http = httpRouter();
const MAX_REMINDER_BODY_BYTES = 16 * 1024; // 16 KB
const textEncoder = new TextEncoder();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

/**
 * GET /api/n8n/overdue-loans
 * Authenticated via HMAC-SHA256 signature on canonical string `${timestamp}.`.
 * Always computes today's UTC date server-side (no unsigned query overrides).
 */
http.route({
  path: "/api/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.N8N_SHARED_SECRET ?? "";
    const verification = await verifyHmacSignature({
      rawBody: "",
      timestampHeader: request.headers.get(HMAC_TIMESTAMP_HEADER),
      signatureHeader: request.headers.get(HMAC_SIGNATURE_HEADER),
      secret,
    });

    if (!verification.valid) {
      return jsonResponse(
        { error: "Unauthorized", reason: verification.reason },
        401
      );
    }

    const loans = await ctx.runQuery(internal.n8n.getOverdueLoans, {});

    return jsonResponse({
      loans,
      count: loans.length,
      generatedAt: new Date().toISOString(),
    });
  }),
});

/**
 * POST /api/n8n/reminder-status
 * Authenticated via HMAC-SHA256 signature on canonical string `${timestamp}.${rawBody}`.
 * Enforces a 16 KB body limit and records reminder status idempotently.
 */
http.route({
  path: "/api/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const declaredLength = request.headers.get("content-length");
    if (declaredLength && /^\d+$/.test(declaredLength.trim())) {
      if (Number(declaredLength.trim()) > MAX_REMINDER_BODY_BYTES) {
        return jsonResponse({ error: "Payload Too Large" }, 413);
      }
    }

    const rawBody = await request.text();
    if (textEncoder.encode(rawBody).byteLength > MAX_REMINDER_BODY_BYTES) {
      return jsonResponse({ error: "Payload Too Large" }, 413);
    }

    const secret = process.env.N8N_SHARED_SECRET ?? "";
    const verification = await verifyHmacSignature({
      rawBody,
      timestampHeader: request.headers.get(HMAC_TIMESTAMP_HEADER),
      signatureHeader: request.headers.get(HMAC_SIGNATURE_HEADER),
      secret,
    });

    if (!verification.valid) {
      return jsonResponse(
        { error: "Unauthorized", reason: verification.reason },
        401
      );
    }

    let rawParsed: unknown;
    try {
      rawParsed = JSON.parse(rawBody);
    } catch {
      return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    if (!rawParsed || typeof rawParsed !== "object" || Array.isArray(rawParsed)) {
      return jsonResponse(
        { error: "Invalid JSON payload: expected a JSON object" },
        400
      );
    }

    const parsed = rawParsed as Record<string, unknown>;
    const loanId = parsed.loanId;
    const idempotencyKey = parsed.idempotencyKey;
    const status = parsed.status;

    if (parsed.channel !== undefined && typeof parsed.channel !== "string") {
      return jsonResponse(
        { error: "Bad Request: channel must be a string when provided" },
        400
      );
    }
    if (parsed.summary !== undefined && typeof parsed.summary !== "string") {
      return jsonResponse(
        { error: "Bad Request: summary must be a string when provided" },
        400
      );
    }

    const channel = parsed.channel;
    const summary = parsed.summary;

    if (
      typeof loanId !== "string" ||
      loanId.trim().length === 0 ||
      typeof idempotencyKey !== "string" ||
      idempotencyKey.trim().length === 0 ||
      (status !== "sent" && status !== "failed")
    ) {
      return jsonResponse(
        {
          error:
            "Bad Request: loanId, idempotencyKey, and status ('sent' | 'failed') are required",
        },
        400
      );
    }

    try {
      const result = await ctx.runMutation(internal.n8n.recordReminderStatus, {
        loanId: loanId as Id<"loanRequests">,
        idempotencyKey: idempotencyKey.trim(),
        status,
        channel,
        summary,
      });
      return jsonResponse(result, 200);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unable to record reminder";
      const statusCode = message.toLowerCase().includes("not found") ? 404 : 400;
      return jsonResponse({ error: message }, statusCode);
    }
  }),
});

export default http;
