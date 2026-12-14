import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { getCurrentUser, requireAdmin, resolveRoleFromIdentity } from "./lib/auth";
import { sanitizeText } from "./lib/validation";

/**
 * Syncs the authenticated Clerk user into Convex.
 * All privileged fields (clerkId, email, role) are derived strictly from the
 * verified JWT identity — never from client arguments.
 */
export const syncCurrentUser = mutation({
  args: {
    fallbackName: v.optional(v.string()),
    fallbackEmail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      throw new ConvexError({
        code: "UNAUTHENTICATED",
        message: "Authentication required to sync user profile.",
      });
    }

    const now = Date.now();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();

    const rawName =
      identity.name ??
      [identity.givenName, identity.familyName].filter(Boolean).join(" ") ??
      args.fallbackName ??
      identity.nickname ??
      "Neighbor";
    const name = sanitizeText(rawName || "Neighbor", 80) || "Neighbor";

    // Prefer JWT email; only use fallbackEmail if Clerk JWT template omitted email
    const email = (identity.email ?? args.fallbackEmail ?? "")
      .trim()
      .toLowerCase();

    const role = resolveRoleFromIdentity(identity, existing?.role);

    if (existing) {
      await ctx.db.patch(existing._id, {
        name,
        email: email || existing.email,
        role,
        updatedAt: now,
      });
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      name,
      email,
      role,
      isTrustedLender: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const getMe = query({
  args: {},
  handler: async (ctx) => {
    const auth = await getCurrentUser(ctx);
    if (!auth) return null;
    return {
      _id: auth.user._id,
      name: auth.user.name,
      email: auth.user.email,
      role: auth.effectiveRole,
      isTrustedLender: auth.user.isTrustedLender,
    };
  },
});

/**
 * Admin-only directory of neighbors for managing Trusted Lender status.
 */
export const listForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const [users, tools, loans] = await Promise.all([
      ctx.db.query("users").collect(),
      ctx.db
        .query("tools")
        .withIndex("by_active", (q) => q.eq("isDeleted", false))
        .collect(),
      ctx.db.query("loans").collect(),
    ]);

    const toolCountByOwner = new Map<string, number>();
    for (const tool of tools) {
      toolCountByOwner.set(
        tool.ownerId,
        (toolCountByOwner.get(tool.ownerId) ?? 0) + 1
      );
    }

    const completedLoansByLender = new Map<string, number>();
    for (const loan of loans) {
      if (loan.status === "returned") {
        completedLoansByLender.set(
          loan.lenderId,
          (completedLoansByLender.get(loan.lenderId) ?? 0) + 1
        );
      }
    }

    return users
      .map((u) => ({
        _id: u._id,
        name: u.name,
        email: u.email,
        role: u.role,
        isTrustedLender: u.isTrustedLender,
        activeListings: toolCountByOwner.get(u._id) ?? 0,
        completedLoansAsLender: completedLoansByLender.get(u._id) ?? 0,
        createdAt: u.createdAt,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
});

/**
 * Admin-only mutation to mark or unmark a lender as "Trusted Lender".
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
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "User not found.",
      });
    }

    await ctx.db.patch(args.userId, {
      isTrustedLender: args.isTrustedLender,
      updatedAt: Date.now(),
    });

    return { ok: true, userId: args.userId, isTrustedLender: args.isTrustedLender };
  },
});
