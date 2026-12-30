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

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    const loanId = parsed.loanId;
    const idempotencyKey = parsed.idempotencyKey;
    const status = parsed.status;
    const channel = typeof parsed.channel === "string" ? parsed.channel : undefined;
    const summary = typeof parsed.summary === "string" ? parsed.summary : undefined;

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
      const statusCode = message.includes("not found") ? 404 : 400;
      return jsonResponse({ error: message }, statusCode);
    }
  }),
});

export default http;
