import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import type { UserRole } from "./types";

type AuthCtx = QueryCtx | MutationCtx;

/**
 * Extracts a trusted role from Clerk JWT custom claims if configured.
 * Defaults safely to "user" when absent or unrecognized.
 */
export function extractRoleFromIdentity(
  identity: Record<string, unknown>
): UserRole | null {
  const directRole = identity.role;
  if (directRole === "admin" || directRole === "user") {
    return directRole;
  }
  const publicMetadata = identity.publicMetadata;
  if (
    publicMetadata &&
    typeof publicMetadata === "object" &&
    "role" in publicMetadata
  ) {
    const metaRole = (publicMetadata as Record<string, unknown>).role;
    if (metaRole === "admin" || metaRole === "user") {
      return metaRole;
    }
  }
  return null;
}

/**
 * Looks up the currently authenticated user document, or null if not signed in
 * or not yet synced.
 */
export async function getCurrentUserOrNull(
  ctx: AuthCtx
): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return null;
  }
  return await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .unique();
}

/**
 * Requires a valid authenticated user present in the Convex users table.
 */
export async function requireUser(ctx: AuthCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new Error("Unauthenticated: sign in required");
  }
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", (q) => q.eq("clerkId", identity.subject))
    .unique();
  if (!user) {
    throw new Error("User profile not initialized");
  }
  return user;
}

/**
 * Requires an authenticated user with the "admin" role.
 */
export async function requireAdmin(ctx: AuthCtx): Promise<Doc<"users">> {
  const user = await requireUser(ctx);
  if (user.role !== "admin") {
    throw new Error("Forbidden: admin role required");
  }
  return user;
}

/**
 * Enforces that the acting user owns the given tool.
 */
export function assertToolOwner(
  user: Doc<"users">,
  tool: Pick<Doc<"tools">, "ownerId">
): void {
  if (tool.ownerId !== user._id) {
    throw new Error("Forbidden: only the tool owner can perform this action");
  }
}

/**
 * Enforces that the acting user either owns the given tool or is an admin.
 */
export function assertToolOwnerOrAdmin(
  user: Doc<"users">,
  tool: Pick<Doc<"tools">, "ownerId">
): void {
  if (tool.ownerId !== user._id && user.role !== "admin") {
    throw new Error("Forbidden: owner or admin role required");
  }
}
