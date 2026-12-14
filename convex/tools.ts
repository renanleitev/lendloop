import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAuth } from "./lib/auth";
import { toolCategoryValidator, toolConditionValidator } from "./lib/constants";
import { todayIsoDate, validateToolInput } from "./lib/validation";

/**
 * PUBLIC READ-ONLY CATALOG (Data-Minimized)
 *
 * Intentionally returns ONLY `{ _id, name, category }` for currently available
 * listings. Owner IDs, names, emails, descriptions, and loan details are NEVER
 * returned to unauthenticated callers.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const today = todayIsoDate();

    const [activeTools, approvedLoans] = await Promise.all([
      ctx.db
        .query("tools")
        .withIndex("by_active", (q) => q.eq("isDeleted", false))
        .collect(),
      ctx.db
        .query("loans")
        .withIndex("by_status", (q) => q.eq("status", "approved"))
        .collect(),
    ]);

    const currentlyLoanedToolIds = new Set<string>();
    for (const loan of approvedLoans) {
      // Tool is currently out on loan if approved loan has started (including overdue loans not yet returned)
      if (loan.startDate <= today) {
        currentlyLoanedToolIds.add(loan.toolId);
      }
    }

    return activeTools
      .filter((tool) => !currentlyLoanedToolIds.has(tool._id))
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) => ({
        _id: tool._id,
        name: tool.name,
        category: tool.category,
      }));
  },
});

/**
 * AUTHENTICATED CATALOG
 * Returns all active tools with availability status, Trusted Lender indicator,
 * and minimal owner display name (never owner email or Clerk ID).
 */
export const listAll = query({
  args: {
    category: v.optional(toolCategoryValidator),
  },
  handler: async (ctx, args) => {
    const { user, effectiveRole } = await requireAuth(ctx);
    const today = todayIsoDate();

    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_active_category", (q) =>
            q.eq("isDeleted", false).eq("category", args.category!)
          )
          .collect()
      : await ctx.db
          .query("tools")
          .withIndex("by_active", (q) => q.eq("isDeleted", false))
          .collect();

    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();

    const activeLoanByTool = new Map<
      string,
      { startDate: string; endDate: string }
    >();
    const upcomingReservedRangesByTool = new Map<
      string,
      Array<{ startDate: string; endDate: string }>
    >();

    for (const loan of approvedLoans) {
      const existingRanges = upcomingReservedRangesByTool.get(loan.toolId) ?? [];
      existingRanges.push({ startDate: loan.startDate, endDate: loan.endDate });
      upcomingReservedRangesByTool.set(loan.toolId, existingRanges);

      if (loan.startDate <= today) {
        activeLoanByTool.set(loan.toolId, {
          startDate: loan.startDate,
          endDate: loan.endDate,
        });
      }
    }

    const ownerIds = Array.from(new Set(tools.map((t) => t.ownerId)));
    const owners = await Promise.all(ownerIds.map((id) => ctx.db.get(id)));
    const ownerMap = new Map(
      owners.filter(Boolean).map((o) => [o!._id, o!])
    );

    return tools
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((tool) => {
        const owner = ownerMap.get(tool.ownerId);
        const currentLoan = activeLoanByTool.get(tool._id);
        const reservedRanges = upcomingReservedRangesByTool.get(tool._id) ?? [];

        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          ownerDisplayName: owner?.name ?? "Neighbor",
          ownerIsTrustedLender: owner?.isTrustedLender ?? false,
          isMine: tool.ownerId === user._id,
          canRemove: tool.ownerId === user._id || effectiveRole === "admin",
          availabilityStatus: currentLoan
            ? ("on_loan" as const)
            : ("available" as const),
          currentLoanEndDate: currentLoan?.endDate ?? null,
          reservedRanges,
          createdAt: tool.createdAt,
        };
      });
  },
});

/**
 * Current user's own listings with pending/active loan counts.
 */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAuth(ctx);
    const today = todayIsoDate();

    const myTools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();

    const activeTools = myTools
      .filter((t) => !t.isDeleted)
      .sort((a, b) => b.createdAt - a.createdAt);

    const myLenderLoans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();

    return activeTools.map((tool) => {
      const toolLoans = myLenderLoans.filter((l) => l.toolId === tool._id);
      const pendingCount = toolLoans.filter((l) => l.status === "pending").length;
      const activeLoan = toolLoans.find(
        (l) => l.status === "approved" && l.startDate <= today
      );
      const upcomingApprovedCount = toolLoans.filter(
        (l) => l.status === "approved" && l.startDate > today
      ).length;

      return {
        _id: tool._id,
        name: tool.name,
        category: tool.category,
        condition: tool.condition,
        description: tool.description,
        availabilityStatus: activeLoan
          ? ("on_loan" as const)
          : ("available" as const),
        pendingRequestsCount: pendingCount,
        upcomingApprovedCount,
        createdAt: tool.createdAt,
        updatedAt: tool.updatedAt,
      };
    });
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: toolCategoryValidator,
    condition: toolConditionValidator,
    description: v.string(),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx);

    const validated = validateToolInput({
      name: args.name,
      description: args.description,
    });
    if (!validated.ok) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: validated.error,
      });
    }

    const now = Date.now();
    return await ctx.db.insert("tools", {
      name: validated.name,
      category: args.category,
      condition: args.condition,
      description: validated.description,
      ownerId: user._id,
      isDeleted: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

/**
 * RBAC: Only the listing owner can edit their own listing.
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
    const { user } = await requireAuth(ctx);

    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.isDeleted) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Tool listing not found.",
      });
    }

    if (tool.ownerId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You can only edit your own tool listings.",
      });
    }

    const validated = validateToolInput({
      name: args.name,
      description: args.description,
    });
    if (!validated.ok) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: validated.error,
      });
    }

    await ctx.db.patch(args.toolId, {
      name: validated.name,
      category: args.category,
      condition: args.condition,
      description: validated.description,
      updatedAt: Date.now(),
    });

    return { ok: true };
  },
});

/**
 * RBAC:
 * - Standard user: can delete only their own listings (blocked if an active approved loan is out).
 * - Admin: can remove any listing (soft-deleted to preserve loan audit history).
 * Any pending borrow requests on the removed listing are automatically declined.
 */
export const remove = mutation({
  args: {
    toolId: v.id("tools"),
  },
  handler: async (ctx, args) => {
    const { user, effectiveRole } = await requireAuth(ctx);

    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.isDeleted) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "Tool listing not found.",
      });
    }

    const isOwner = tool.ownerId === user._id;
    const isAdmin = effectiveRole === "admin";

    if (!isOwner && !isAdmin) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You can only delete your own tool listings.",
      });
    }

    const toolLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();

    const hasActiveLoan = toolLoans.some((l) => l.status === "approved");
    if (hasActiveLoan && !isAdmin) {
      throw new ConvexError({
        code: "CONFLICT",
        message:
          "This tool has an active approved loan. Mark it as returned before deleting the listing.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(args.toolId, {
      isDeleted: true,
      deletedAt: now,
      deletedBy: user._id,
      updatedAt: now,
    });

    // Auto-decline any pending requests so borrowers are not left hanging.
    for (const loan of toolLoans) {
      if (loan.status === "pending") {
        await ctx.db.patch(loan._id, {
          status: "declined",
          decidedAt: now,
          updatedAt: now,
        });
      }
    }

    return { ok: true };
  },
});
