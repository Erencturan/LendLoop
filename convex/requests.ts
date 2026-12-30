import { mutation, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { assertToolOwner, requireAdmin, requireUser } from "./lib/auth";
import {
  dateRangesOverlap,
  getTodayIsoDate,
  validateDateRange,
} from "./lib/dates";

async function enrichLoans(ctx: QueryCtx, loans: Doc<"loanRequests">[]) {
  const toolIds = Array.from(new Set(loans.map((l) => l.toolId)));
  const userIds = Array.from(
    new Set(loans.flatMap((l) => [l.ownerId, l.borrowerId]))
  );

  const [tools, users, eventsByLoan] = await Promise.all([
    Promise.all(toolIds.map((id) => ctx.db.get(id))),
    Promise.all(userIds.map((id) => ctx.db.get(id))),
    Promise.all(
      loans.map((loan) =>
        ctx.db
          .query("automationEvents")
          .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
          .collect()
      )
    ),
  ]);

  const toolMap = new Map(tools.filter(Boolean).map((t) => [t!._id, t!]));
  const userMap = new Map(users.filter(Boolean).map((u) => [u!._id, u!]));

  return loans.map((loan, idx) => {
    const tool = toolMap.get(loan.toolId);
    const owner = userMap.get(loan.ownerId);
    const borrower = userMap.get(loan.borrowerId);
    const events = eventsByLoan[idx]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 5)
      .map((ev) => ({
        _id: ev._id,
        eventType: ev.eventType,
        status: ev.status,
        summary: ev.summary,
        channel: ev.channel,
        createdAt: ev.createdAt,
      }));

    return {
      _id: loan._id,
      toolId: loan.toolId,
      toolName: tool?.name ?? "Removed Tool",
      toolCategory: tool?.category ?? "other",
      ownerId: loan.ownerId,
      ownerName: owner?.name ?? "Neighbor",
      ownerIsTrustedLender: owner?.isTrustedLender ?? false,
      borrowerId: loan.borrowerId,
      borrowerName: borrower?.name ?? "Neighbor",
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: loan.status,
      note: loan.note,
      createdAt: loan.createdAt,
      updatedAt: loan.updatedAt,
      returnedAt: loan.returnedAt,
      automationEvents: events,
    };
  });
}

/**
 * Authenticated mutation: submits a borrow request for a date range.
 */
export const create = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const borrower = await requireUser(ctx);
    validateDateRange(args.startDate, args.endDate);

    const todayIso = getTodayIsoDate();
    if (args.startDate < todayIso) {
      throw new Error("Start date cannot be in the past");
    }

    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found");
    }
    if (tool.ownerId === borrower._id) {
      throw new Error("Cannot borrow your own tool");
    }

    const existingPending = await ctx.db
      .query("loanRequests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", args.toolId).eq("status", "pending")
      )
      .collect();
    if (existingPending.some((req) => req.borrowerId === borrower._id)) {
      throw new Error("You already have a pending request for this tool");
    }

    const approvedLoans = await ctx.db
      .query("loanRequests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", args.toolId).eq("status", "approved")
      )
      .collect();

    const hasOverlap = approvedLoans.some((loan) =>
      dateRangesOverlap(args.startDate, args.endDate, loan.startDate, loan.endDate)
    );
    if (hasOverlap) {
      throw new Error("Tool is already booked for overlapping dates");
    }

    const trimmedNote = args.note?.trim();
    if (trimmedNote && trimmedNote.length > 300) {
      throw new Error("Note must be 300 characters or fewer");
    }

    const now = Date.now();
    const loanId = await ctx.db.insert("loanRequests", {
      toolId: args.toolId,
      borrowerId: borrower._id,
      ownerId: tool.ownerId,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      note: trimmedNote || undefined,
      createdAt: now,
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.n8n.sendRequestNotification, {
      loanId,
      eventType: "request_created",
    });

    return loanId;
  },
});

/**
 * Authenticated mutation: tool owner approves a pending borrow request.
 */
export const approve = mutation({
  args: {
    requestId: v.id("loanRequests"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new Error("Borrow request not found");
    }

    const tool = await ctx.db.get(request.toolId);
    if (!tool) {
      throw new Error("Tool not found");
    }
    assertToolOwner(user, tool);

    if (request.status !== "pending") {
      throw new Error("Only pending requests can be approved");
    }

    const approvedLoans = await ctx.db
      .query("loanRequests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", request.toolId).eq("status", "approved")
      )
      .collect();

    const hasOverlap = approvedLoans.some((loan) =>
      dateRangesOverlap(
        request.startDate,
        request.endDate,
        loan.startDate,
        loan.endDate
      )
    );
    if (hasOverlap) {
      throw new Error("Cannot approve: overlaps an existing approved loan");
    }

    const now = Date.now();
    await ctx.db.patch(request._id, {
      status: "approved",
      updatedAt: now,
    });
    await ctx.db.patch(tool._id, {
      availability: "borrowed",
      updatedAt: now,
    });

    await ctx.scheduler.runAfter(0, internal.n8n.sendRequestNotification, {
      loanId: request._id,
      eventType: "request_approved",
    });

    return { _id: request._id, status: "approved" as const };
  },
});

/**
 * Authenticated mutation: tool owner declines a pending borrow request.
 */
export const decline = mutation({
  args: {
    requestId: v.id("loanRequests"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new Error("Borrow request not found");
    }

    const tool = await ctx.db.get(request.toolId);
    if (!tool) {
      throw new Error("Tool not found");
    }
    assertToolOwner(user, tool);

    if (request.status !== "pending") {
      throw new Error("Only pending requests can be declined");
    }

    await ctx.db.patch(request._id, {
      status: "declined",
      updatedAt: Date.now(),
    });

    await ctx.scheduler.runAfter(0, internal.n8n.sendRequestNotification, {
      loanId: request._id,
      eventType: "request_declined",
    });

    return { _id: request._id, status: "declined" as const };
  },
});

/**
 * Authenticated mutation: tool owner marks an approved loan as returned.
 */
export const markReturned = mutation({
  args: {
    requestId: v.id("loanRequests"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new Error("Borrow request not found");
    }

    const tool = await ctx.db.get(request.toolId);
    if (!tool) {
      throw new Error("Tool not found");
    }
    assertToolOwner(user, tool);

    if (request.status !== "approved") {
      throw new Error("Only approved loans can be marked as returned");
    }

    const now = Date.now();
    await ctx.db.patch(request._id, {
      status: "returned",
      returnedAt: now,
      updatedAt: now,
    });

    const remainingApproved = await ctx.db
      .query("loanRequests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", request.toolId).eq("status", "approved")
      )
      .collect();

    if (remainingApproved.length === 0) {
      await ctx.db.patch(tool._id, {
        availability: "available",
        updatedAt: now,
      });
    }

    await ctx.scheduler.runAfter(0, internal.n8n.sendRequestNotification, {
      loanId: request._id,
      eventType: "loan_returned",
    });

    return { _id: request._id, status: "returned" as const };
  },
});

/**
 * Authenticated mutation: borrower cancels their own pending request.
 */
export const cancel = mutation({
  args: {
    requestId: v.id("loanRequests"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const request = await ctx.db.get(args.requestId);
    if (!request) {
      throw new Error("Borrow request not found");
    }
    if (request.borrowerId !== user._id) {
      throw new Error("Forbidden: only the borrower can cancel this request");
    }
    if (request.status !== "pending") {
      throw new Error("Only pending requests can be cancelled");
    }

    await ctx.db.patch(request._id, {
      status: "cancelled",
      updatedAt: Date.now(),
    });

    return { _id: request._id, status: "cancelled" as const };
  },
});

/**
 * Authenticated query: borrow requests submitted by the signed-in user.
 */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loanRequests")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();

    loans.sort((a, b) => b.createdAt - a.createdAt);
    return await enrichLoans(ctx, loans);
  },
});

/**
 * Authenticated query: incoming borrow requests on tools owned by the signed-in user.
 */
export const listIncoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loanRequests")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();

    loans.sort((a, b) => b.createdAt - a.createdAt);
    return await enrichLoans(ctx, loans);
  },
});

/**
 * Admin-only query: lists all loans across the entire platform.
 */
export const listAllAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loanRequests").collect();
    loans.sort((a, b) => b.createdAt - a.createdAt);
    return await enrichLoans(ctx, loans);
  },
});
