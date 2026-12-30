import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { automationEventTypeValidator } from "./schema";
import { calculateDaysOverdue, getTodayIsoDate } from "./lib/dates";
import {
  HMAC_EVENT_ID_HEADER,
  HMAC_SIGNATURE_HEADER,
  HMAC_TIMESTAMP_HEADER,
  signPayload,
} from "./lib/hmac";

const MAX_IDEMPOTENCY_KEY_LEN = 128;
const MAX_SUMMARY_LEN = 500;
const MAX_CHANNEL_LEN = 64;

const requestEventTypeValidator = v.union(
  v.literal("request_created"),
  v.literal("request_approved"),
  v.literal("request_declined"),
  v.literal("loan_returned")
);

/**
 * Internal query returning ONLY the minimal fields required for Workflow 1
 * (Request Notification). No user roles, no full records, no unrelated data.
 */
export const getNotificationContext = internalQuery({
  args: {
    loanId: v.id("loanRequests"),
    eventType: requestEventTypeValidator,
  },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) return null;

    const tool = await ctx.db.get(loan.toolId);
    const recipientId =
      args.eventType === "request_created" ? loan.ownerId : loan.borrowerId;
    const recipient = await ctx.db.get(recipientId);
    if (!recipient) return null;

    return {
      loanId: loan._id,
      status: loan.status,
      toolName: tool?.name ?? "Tool",
      recipientName: recipient.name,
      recipientEmail: recipient.email,
      startDate: loan.startDate,
      endDate: loan.endDate,
    };
  },
});

/**
 * Internal mutation: records an automation event idempotently using idempotencyKey.
 */
export const recordAutomationEvent = internalMutation({
  args: {
    loanId: v.id("loanRequests"),
    eventType: automationEventTypeValidator,
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    summary: v.string(),
    channel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing) {
      return { ok: true, deduplicated: true, eventId: existing._id };
    }

    const eventId = await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      eventType: args.eventType,
      idempotencyKey: args.idempotencyKey,
      status: args.status,
      summary: args.summary,
      channel: args.channel,
      createdAt: Date.now(),
    });

    return { ok: true, deduplicated: false, eventId };
  },
});

/**
 * Internal action triggered by loan mutations to call n8n Workflow 1.
 * Signs the minimized payload with HMAC-SHA256 + timestamp.
 */
export const sendRequestNotification = internalAction({
  args: {
    loanId: v.id("loanRequests"),
    eventType: requestEventTypeValidator,
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    skipped?: boolean;
    ok?: boolean;
    reason?: string;
    status?: number;
    eventId?: string;
    error?: string;
  }> => {
    const webhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;
    const sharedSecret = process.env.N8N_SHARED_SECRET;

    if (!webhookUrl || !sharedSecret) {
      return { skipped: true, reason: "n8n webhook environment variables not set" };
    }

    let parsedWebhookUrl: URL;
    try {
      parsedWebhookUrl = new URL(webhookUrl);
    } catch {
      return { skipped: true, reason: "Invalid n8n webhook URL" };
    }
    if (
      parsedWebhookUrl.protocol !== "https:" &&
      parsedWebhookUrl.protocol !== "http:"
    ) {
      return { skipped: true, reason: "Unsupported n8n webhook URL protocol" };
    }

    const context: {
      loanId: string;
      status: string;
      toolName: string;
      recipientName: string;
      recipientEmail: string;
      startDate: string;
      endDate: string;
    } | null = await ctx.runQuery(internal.n8n.getNotificationContext, {
      loanId: args.loanId,
      eventType: args.eventType,
    });
    if (!context) {
      return { skipped: true, reason: "Loan or recipient not found" };
    }

    const occurredAt = new Date().toISOString();
    const eventId = `${args.eventType}:${context.loanId}:${Date.now()}`;

    const payload = {
      eventId,
      eventType: args.eventType,
      loanId: context.loanId,
      status: context.status,
      toolName: context.toolName,
      recipientName: context.recipientName,
      recipientEmail: context.recipientEmail,
      startDate: context.startDate,
      endDate: context.endDate,
      occurredAt,
    };

    const rawBody = JSON.stringify(payload);
    const { timestamp, signature } = await signPayload(rawBody, sharedSecret);

    try {
      const response = await fetch(parsedWebhookUrl.toString(), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [HMAC_TIMESTAMP_HEADER]: timestamp,
          [HMAC_SIGNATURE_HEADER]: signature,
          [HMAC_EVENT_ID_HEADER]: eventId,
        },
        body: rawBody,
        signal: AbortSignal.timeout(10_000),
      });

      if (!response.ok) {
        await ctx.runMutation(internal.n8n.recordAutomationEvent, {
          loanId: args.loanId,
          eventType: "automation_failed",
          idempotencyKey: `notify-fail:${eventId}`,
          status: "failed",
          summary: `Notification webhook failed (HTTP ${response.status})`,
          channel: "n8n",
        });
        return { ok: false, status: response.status };
      }

      await ctx.runMutation(internal.n8n.recordAutomationEvent, {
        loanId: args.loanId,
        eventType: "request_notification_sent",
        idempotencyKey: `notify:${eventId}`,
        status: "sent",
        summary: `Notification sent (${args.eventType.replace("_", " ")})`,
        channel: "n8n",
      });

      return { ok: true, eventId };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown network error";
      await ctx.runMutation(internal.n8n.recordAutomationEvent, {
        loanId: args.loanId,
        eventType: "automation_failed",
        idempotencyKey: `notify-error:${eventId}`,
        status: "failed",
        summary: `Notification dispatch error: ${message.slice(0, 120)}`,
        channel: "n8n",
      });
      return { ok: false, error: message };
    }
  },
});

/**
 * Internal query for Workflow 2 (Overdue Reminders).
 * Always computes today's UTC date server-side and excludes loans that already
 * have a "sent" overdue reminder recorded for today.
 */
export const getOverdueLoans = internalQuery({
  args: {},
  handler: async (ctx) => {
    const todayIso = getTodayIsoDate();
    const approvedLoans = await ctx.db
      .query("loanRequests")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    const overdue = approvedLoans.filter((loan) => loan.endDate < todayIso);

    const results = await Promise.all(
      overdue.map(async (loan) => {
        const todayKey = `overdue-reminder:${loan._id}:${todayIso}`;
        const alreadySent = await ctx.db
          .query("automationEvents")
          .withIndex("by_idempotency_key", (q) =>
            q.eq("idempotencyKey", todayKey)
          )
          .unique();

        if (alreadySent && alreadySent.status === "sent") {
          return null;
        }

        const [tool, borrower] = await Promise.all([
          ctx.db.get(loan.toolId),
          ctx.db.get(loan.borrowerId),
        ]);
        if (!borrower) return null;
        return {
          loanId: loan._id,
          toolName: tool?.name ?? "Tool",
          borrowerName: borrower.name,
          borrowerEmail: borrower.email,
          dueDate: loan.endDate,
          daysOverdue: calculateDaysOverdue(loan.endDate, todayIso),
        };
      })
    );

    return results.filter((item): item is NonNullable<typeof item> => item !== null);
  },
});

/**
 * Internal mutation called by POST /api/n8n/reminder-status.
 * Validates loan state, input field lengths, and loanId binding on idempotency hits.
 */
export const recordReminderStatus = internalMutation({
  args: {
    loanId: v.id("loanRequests"),
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.optional(v.string()),
    summary: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const idempotencyKey = args.idempotencyKey.trim();
    const channel = args.channel?.trim();
    const rawSummary = args.summary?.trim();

    if (idempotencyKey.length === 0 || idempotencyKey.length > MAX_IDEMPOTENCY_KEY_LEN) {
      throw new Error(
        `idempotencyKey must be between 1 and ${MAX_IDEMPOTENCY_KEY_LEN} characters`
      );
    }
    if (rawSummary && rawSummary.length > MAX_SUMMARY_LEN) {
      throw new Error(`summary must be ${MAX_SUMMARY_LEN} characters or fewer`);
    }
    if (channel && channel.length > MAX_CHANNEL_LEN) {
      throw new Error(`channel must be ${MAX_CHANNEL_LEN} characters or fewer`);
    }

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new Error("Loan not found");
    }
    if (loan.status !== "approved") {
      throw new Error("Reminders can only be recorded for approved loans");
    }

    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", idempotencyKey)
      )
      .unique();

    if (existing) {
      if (existing.loanId !== args.loanId) {
        throw new Error("Idempotency key belongs to a different loan");
      }
      return { ok: true, deduplicated: true, eventId: existing._id };
    }

    const eventType =
      args.status === "sent" ? "overdue_reminder_sent" : "automation_failed";
    const summary =
      rawSummary ||
      (args.status === "sent"
        ? "Overdue reminder sent"
        : "Overdue reminder failed");

    const eventId = await ctx.db.insert("automationEvents", {
      loanId: args.loanId,
      eventType,
      idempotencyKey,
      status: args.status,
      summary,
      channel: channel || "n8n",
      createdAt: Date.now(),
    });

    return { ok: true, deduplicated: false, eventId };
  },
});
