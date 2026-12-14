import { ConvexError } from "convex/values";
import type { UserIdentity } from "convex/server";
import type { Doc } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { UserRole } from "./constants";

type AuthCtx = QueryCtx | MutationCtx;

function getAdminEmailAllowlist(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Resolves a user's authoritative role from verified Clerk JWT claims
 * and optional server-side ADMIN_EMAILS bootstrap allowlist.
 * Role is NEVER accepted from client-supplied mutation arguments.
 */
export function resolveRoleFromIdentity(
  identity: UserIdentity,
  existingRole?: UserRole
): UserRole {
  const claims = identity as Record<string, unknown>;
  const directRole = claims.role;
  const publicMetadata = claims.publicMetadata as
    | Record<string, unknown>
    | undefined;
  const metadataRole = publicMetadata?.role;

  if (directRole === "admin" || metadataRole === "admin") {
    return "admin";
  }

  const email = identity.email?.toLowerCase();
  if (email && getAdminEmailAllowlist().has(email)) {
    return "admin";
  }

  // If the Clerk JWT explicitly specifies "user", respect demotion unless in ADMIN_EMAILS.
  if (directRole === "user" || metadataRole === "user") {
    return "user";
  }

  return existingRole ?? "user";
}

export async function getCurrentUser(
  ctx: AuthCtx
): Promise<{
  user: Doc<"users">;
  identity: UserIdentity;
  effectiveRole: UserRole;
} | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    return null;
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();

  if (!user) {
    return null;
  }

  const effectiveRole = resolveRoleFromIdentity(identity, user.role);
  return { user, identity, effectiveRole };
}

export async function requireAuth(ctx: AuthCtx): Promise<{
  user: Doc<"users">;
  identity: UserIdentity;
  effectiveRole: UserRole;
}> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) {
    throw new ConvexError({
      code: "UNAUTHENTICATED",
      message: "You must be signed in to perform this action.",
    });
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .unique();

  if (!user) {
    throw new ConvexError({
      code: "USER_NOT_SYNCED",
      message: "Your profile is still initializing. Please try again in a moment.",
    });
  }

  const effectiveRole = resolveRoleFromIdentity(identity, user.role);
  return { user, identity, effectiveRole };
}

export async function requireAdmin(ctx: AuthCtx): Promise<{
  user: Doc<"users">;
  identity: UserIdentity;
  effectiveRole: "admin";
}> {
  const auth = await requireAuth(ctx);
  if (auth.effectiveRole !== "admin") {
    throw new ConvexError({
      code: "FORBIDDEN",
      message: "Administrator privileges are required for this action.",
    });
  }
  return { ...auth, effectiveRole: "admin" };
}
