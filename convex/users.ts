import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import {
  extractRoleFromIdentity,
  getCurrentUserOrNull,
  requireAdmin,
} from "./lib/auth";

/**
 * Syncs the signed-in Clerk user into the Convex users table.
 * Role is NEVER accepted from client input — it is derived exclusively from
 * verified Clerk JWT claims, defaulting safely to "user". If the "admin" claim
 * is removed in Clerk, the user is demoted back to "user" on next sync.
 */
export const syncCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new Error("Unauthenticated: sign in required");
    }

    const jwtRole = extractRoleFromIdentity(
      identity as unknown as Record<string, unknown>
    );
    const resolvedRole = jwtRole ?? "user";
    const name =
      identity.name?.trim() ||
      identity.nickname?.trim() ||
      identity.email?.split("@")[0] ||
      "Neighbor";
    const email = identity.email?.trim() || "";

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      const patch: Partial<{
        name: string;
        email: string;
        role: "user" | "admin";
      }> = {};
      if (existing.name !== name) patch.name = name;
      if (existing.email !== email) patch.email = email;
      if (existing.role !== resolvedRole) patch.role = resolvedRole;

      if (Object.keys(patch).length > 0) {
        await ctx.db.patch(existing._id, patch);
      }
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      name,
      email,
      role: resolvedRole,
      isTrustedLender: false,
      createdAt: Date.now(),
    });
  },
});

/**
 * Returns the currently signed-in user's minimal profile (no PII leakage).
 */
export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUserOrNull(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      name: user.name,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
    };
  },
});

/**
 * Admin-only: lists users for Trusted Lender management (minimized fields, no email).
 */
export const listUsersAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return users
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((u) => ({
        _id: u._id,
        name: u.name,
        role: u.role,
        isTrustedLender: u.isTrustedLender,
        createdAt: u.createdAt,
      }));
  },
});

/**
 * Admin-only: marks or unmarks a lender as a "Trusted Lender".
 */
export const setTrustedLender = mutation({
  args: {
    userId: v.id("users"),
    isTrustedLender: v.boolean(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) {
      throw new Error("User not found");
    }
    await ctx.db.patch(args.userId, {
      isTrustedLender: args.isTrustedLender,
    });
    return { _id: args.userId, isTrustedLender: args.isTrustedLender };
  },
});
