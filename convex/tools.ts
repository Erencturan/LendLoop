import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import {
  toolCategoryValidator,
  toolConditionValidator,
} from "./schema";
import {
  assertToolOwner,
  assertToolOwnerOrAdmin,
  requireUser,
} from "./lib/auth";

/**
 * PUBLIC read-only query for the landing page.
 * Strict data minimization: returns ONLY available tools with { _id, name, category }.
 * Zero owner details, zero email, zero condition, zero description.
 */
export const listPublicAvailable = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_availability", (q) => q.eq("availability", "available"))
      .collect();

    return tools
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
      }));
  },
});

/**
 * Authenticated query: lists all tools with availability status and lender display name.
 * Optional category filter. Never exposes lender email.
 */
export const listAuthenticated = query({
  args: {
    category: v.optional(toolCategoryValidator),
  },
  handler: async (ctx, args) => {
    const currentUser = await requireUser(ctx);

    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_category", (q) => q.eq("category", args.category!))
          .collect()
      : await ctx.db.query("tools").collect();

    const ownerIds = Array.from(new Set(tools.map((t) => t.ownerId)));
    const owners = await Promise.all(ownerIds.map((id) => ctx.db.get(id)));
    const ownerMap = new Map(
      owners.filter(Boolean).map((owner) => [owner!._id, owner!])
    );

    return tools
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) => {
        const owner = ownerMap.get(tool.ownerId);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          availability: tool.availability,
          ownerId: tool.ownerId,
          ownerName: owner?.name ?? "Neighbor",
          ownerIsTrustedLender: owner?.isTrustedLender ?? false,
          isOwnTool: tool.ownerId === currentUser._id,
          createdAt: tool.createdAt,
        };
      });
  },
});

/**
 * Authenticated query: lists tools owned by the signed-in user.
 */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const currentUser = await requireUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", currentUser._id))
      .collect();

    return tools.sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * Authenticated mutation: creates a new tool listing owned by the signed-in user.
 */
export const create = mutation({
  args: {
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    const name = args.name.trim();
    const description = args.description.trim();
    if (name.length < 2 || name.length > 100) {
      throw new Error("Tool name must be between 2 and 100 characters");
    }
    if (description.length < 5 || description.length > 500) {
      throw new Error("Description must be between 5 and 500 characters");
    }

    const now = Date.now();
    return await ctx.db.insert("tools", {
      name,
      category: args.category,
      condition: args.condition,
      description,
      ownerId: user._id,
      availability: "available",
      createdAt: now,
      updatedAt: now,
    });
  },
});

/**
 * Authenticated mutation: edits a tool listing. Owner-only.
 */
export const update = mutation({
  args: {
    toolId: v.id("tools"),
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found");
    }
    assertToolOwner(user, tool);

    const name = args.name.trim();
    const description = args.description.trim();
    if (name.length < 2 || name.length > 100) {
      throw new Error("Tool name must be between 2 and 100 characters");
    }
    if (description.length < 5 || description.length > 500) {
      throw new Error("Description must be between 5 and 500 characters");
    }

    await ctx.db.patch(args.toolId, {
      name,
      category: args.category,
      condition: args.condition,
      description,
      updatedAt: Date.now(),
    });

    return args.toolId;
  },
});

/**
 * Authenticated mutation: removes a tool listing.
 * Allowed for the tool's owner or an admin, provided there is no active approved loan.
 */
export const remove = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool) {
      throw new Error("Tool not found");
    }
    assertToolOwnerOrAdmin(user, tool);

    const activeLoans = await ctx.db
      .query("loanRequests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", args.toolId).eq("status", "approved")
      )
      .collect();

    if (activeLoans.length > 0) {
      throw new Error(
        "Cannot delete a tool with an active approved loan. Mark the loan as returned first."
      );
    }

    // Cancel any open pending requests on the removed tool so borrowers see clean state.
    const pendingLoans = await ctx.db
      .query("loanRequests")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", args.toolId).eq("status", "pending")
      )
      .collect();
    const now = Date.now();
    for (const loan of pendingLoans) {
      await ctx.db.patch(loan._id, { status: "cancelled", updatedAt: now });
    }

    await ctx.db.delete(args.toolId);
    return { deleted: true, toolId: args.toolId };
  },
});
