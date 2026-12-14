import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAuth } from "./lib/auth";
import {
  datesOverlap,
  MAX_LOAN_NOTE_LEN,
  sanitizeText,
  todayIsoDate,
  validateDateRange,
} from "./lib/validation";

type AutomationActivitySummary = {
  workflow: Doc<"automationEvents">["workflow"];
  eventType: string;
  status: Doc<"automationEvents">["status"];
  summary: string;
  updatedAt: number;
};

async function enrichLoans(ctx: QueryCtx, loans: Doc<"loans">[]) {
  const userIds = new Set<string>();
  for (const loan of loans) {
    userIds.add(loan.lenderId);
    userIds.add(loan.borrowerId);
  }

  const userDocs = await Promise.all(
    Array.from(userIds).map((id) => ctx.db.get(id as Doc<"users">["_id"]))
  );
  const userMap = new Map(
    userDocs.filter(Boolean).map((u) => [u!._id, u!])
  );

  const today = todayIsoDate();

  const enriched = await Promise.all(
    loans.map(async (loan) => {
      const events = await ctx.db
        .query("automationEvents")
        .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
        .collect();

      events.sort((a, b) => b.updatedAt - a.updatedAt);

      const recentAutomation: AutomationActivitySummary[] = events
        .slice(0, 3)
        .map((e) => ({
          workflow: e.workflow,
          eventType: e.eventType,
          status: e.status,
          summary: e.summary,
          updatedAt: e.updatedAt,
        }));

      const lender = userMap.get(loan.lenderId);
      const borrower = userMap.get(loan.borrowerId);
      const isOverdue = loan.status === "approved" && loan.endDate < today;

      return {
        _id: loan._id,
        toolId: loan.toolId,
        toolName: loan.toolNameSnapshot,
        lenderName: lender?.name ?? "Neighbor",
        lenderIsTrusted: lender?.isTrustedLender ?? false,
        borrowerName: borrower?.name ?? "Neighbor",
        startDate: loan.startDate,
        endDate: loan.endDate,
        note: loan.note ?? null,
        status: loan.status,
        isOverdue,
        reminderCount: loan.reminderCount,
        lastReminderSentAt: loan.lastReminderSentAt ?? null,
        recentAutomation,
        createdAt: loan.createdAt,
        decidedAt: loan.decidedAt ?? null,
        returnedAt: loan.returnedAt ?? null,
      };
    })
  );

  return enriched.sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Request to borrow a tool for a date range.
 * Enforces: signed-in user, cannot borrow own tool, valid date range, no overlap with approved loans.
 * Triggers n8n Request Notification workflow asynchronously.
 */
export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx);

    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.isDeleted) {
      throw new ConvexError({
        code: "NOT_FOUND",
        message: "This tool is no longer available.",
      });
    }

    if (tool.ownerId === user._id) {
      throw new ConvexError({
        code: "INVALID_OPERATION",
        message: "You cannot request to borrow your own tool.",
      });
    }

    const dateCheck = validateDateRange(args.startDate, args.endDate);
    if (!dateCheck.ok) {
      throw new ConvexError({
        code: "VALIDATION_ERROR",
        message: dateCheck.error,
      });
    }

    const existingApproved = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", args.toolId).eq("status", "approved")
      )
      .collect();

    const conflictingLoan = existingApproved.find((loan) =>
      datesOverlap(args.startDate, args.endDate, loan.startDate, loan.endDate)
    );
    if (conflictingLoan) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `This tool is already booked from ${conflictingLoan.startDate} to ${conflictingLoan.endDate}.`,
      });
    }

    const lender = await ctx.db.get(tool.ownerId);
    const now = Date.now();
    const cleanedNote = args.note
      ? sanitizeText(args.note, MAX_LOAN_NOTE_LEN)
      : undefined;

    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      toolNameSnapshot: tool.name,
      lenderId: tool.ownerId,
      borrowerId: user._id,
      startDate: args.startDate,
      endDate: args.endDate,
      note: cleanedNote || undefined,
      status: "pending",
      reminderCount: 0,
      createdAt: now,
      updatedAt: now,
    });

    const eventId = `req:${loanId}:requested:${now}`;
    await ctx.db.insert("automationEvents", {
      idempotencyKey: eventId,
      loanId,
      workflow: "request_notification",
      eventType: "loan.requested",
      status: "queued",
      channel: "n8n_webhook",
      summary: "Request notification queued for lender",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (lender?.email) {
      await ctx.scheduler.runAfter(
        0,
        internal.automation.dispatchRequestNotification,
        {
          eventId,
          eventType: "loan.requested",
          loanId,
          toolName: tool.name,
          status: "pending",
          startDate: args.startDate,
          endDate: args.endDate,
          recipientEmail: lender.email,
          recipientName: lender.name,
          actorName: user.name,
          attempt: 1,
        }
      );
    }

    return loanId;
  },
});

/**
 * Lender approves a pending borrow request.
 * RBAC: strictly requires loan.lenderId === currentUser._id.
 */
export const approve = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx);

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Request not found." });
    }
    if (loan.lenderId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner can approve this request.",
      });
    }
    if (loan.status !== "pending") {
      throw new ConvexError({
        code: "INVALID_STATE",
        message: `Cannot approve a request with status "${loan.status}".`,
      });
    }

    // Re-check overlaps atomically to prevent double-booking
    const approvedLoans = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) =>
        q.eq("toolId", loan.toolId).eq("status", "approved")
      )
      .collect();

    const conflict = approvedLoans.find((other) =>
      datesOverlap(loan.startDate, loan.endDate, other.startDate, other.endDate)
    );
    if (conflict) {
      throw new ConvexError({
        code: "CONFLICT",
        message: `Dates conflict with an already approved loan (${conflict.startDate} to ${conflict.endDate}).`,
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "approved",
      decidedAt: now,
      updatedAt: now,
    });

    const borrower = await ctx.db.get(loan.borrowerId);
    const eventId = `req:${loan._id}:approved:${now}`;

    await ctx.db.insert("automationEvents", {
      idempotencyKey: eventId,
      loanId: loan._id,
      workflow: "request_notification",
      eventType: "loan.approved",
      status: "queued",
      channel: "n8n_webhook",
      summary: "Approval notification queued for borrower",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (borrower?.email) {
      await ctx.scheduler.runAfter(
        0,
        internal.automation.dispatchRequestNotification,
        {
          eventId,
          eventType: "loan.approved",
          loanId: loan._id,
          toolName: loan.toolNameSnapshot,
          status: "approved",
          startDate: loan.startDate,
          endDate: loan.endDate,
          recipientEmail: borrower.email,
          recipientName: borrower.name,
          actorName: user.name,
          attempt: 1,
        }
      );
    }

    return { ok: true };
  },
});

/**
 * Lender declines a pending borrow request.
 * RBAC: strictly requires loan.lenderId === currentUser._id.
 */
export const decline = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx);

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Request not found." });
    }
    if (loan.lenderId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the tool owner can decline this request.",
      });
    }
    if (loan.status !== "pending") {
      throw new ConvexError({
        code: "INVALID_STATE",
        message: `Cannot decline a request with status "${loan.status}".`,
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "declined",
      decidedAt: now,
      updatedAt: now,
    });

    const borrower = await ctx.db.get(loan.borrowerId);
    const eventId = `req:${loan._id}:declined:${now}`;

    await ctx.db.insert("automationEvents", {
      idempotencyKey: eventId,
      loanId: loan._id,
      workflow: "request_notification",
      eventType: "loan.declined",
      status: "queued",
      channel: "n8n_webhook",
      summary: "Decline notification queued for borrower",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (borrower?.email) {
      await ctx.scheduler.runAfter(
        0,
        internal.automation.dispatchRequestNotification,
        {
          eventId,
          eventType: "loan.declined",
          loanId: loan._id,
          toolName: loan.toolNameSnapshot,
          status: "declined",
          startDate: loan.startDate,
          endDate: loan.endDate,
          recipientEmail: borrower.email,
          recipientName: borrower.name,
          actorName: user.name,
          attempt: 1,
        }
      );
    }

    return { ok: true };
  },
});

/**
 * Borrower cancels their own pending request.
 * RBAC: strictly requires loan.borrowerId === currentUser._id.
 */
export const cancel = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx);

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Request not found." });
    }
    if (loan.borrowerId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "You can only cancel your own pending requests.",
      });
    }
    if (loan.status !== "pending") {
      throw new ConvexError({
        code: "INVALID_STATE",
        message: "Only pending requests can be cancelled.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "cancelled",
      updatedAt: now,
    });

    return { ok: true };
  },
});

/**
 * Lender confirms a loaned tool has been returned.
 * RBAC: strictly requires loan.lenderId === currentUser._id and status === "approved".
 */
export const markReturned = mutation({
  args: {
    loanId: v.id("loans"),
  },
  handler: async (ctx, args) => {
    const { user } = await requireAuth(ctx);

    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      throw new ConvexError({ code: "NOT_FOUND", message: "Loan not found." });
    }
    if (loan.lenderId !== user._id) {
      throw new ConvexError({
        code: "FORBIDDEN",
        message: "Only the lender can confirm a tool has been returned.",
      });
    }
    if (loan.status !== "approved") {
      throw new ConvexError({
        code: "INVALID_STATE",
        message: "Only active approved loans can be marked as returned.",
      });
    }

    const now = Date.now();
    await ctx.db.patch(loan._id, {
      status: "returned",
      returnedAt: now,
      updatedAt: now,
    });

    const borrower = await ctx.db.get(loan.borrowerId);
    const eventId = `req:${loan._id}:returned:${now}`;

    await ctx.db.insert("automationEvents", {
      idempotencyKey: eventId,
      loanId: loan._id,
      workflow: "request_notification",
      eventType: "loan.returned",
      status: "queued",
      channel: "n8n_webhook",
      summary: "Return confirmation queued for borrower",
      attempts: 0,
      createdAt: now,
      updatedAt: now,
    });

    if (borrower?.email) {
      await ctx.scheduler.runAfter(
        0,
        internal.automation.dispatchRequestNotification,
        {
          eventId,
          eventType: "loan.returned",
          loanId: loan._id,
          toolName: loan.toolNameSnapshot,
          status: "returned",
          startDate: loan.startDate,
          endDate: loan.endDate,
          recipientEmail: borrower.email,
          recipientName: borrower.name,
          actorName: user.name,
          attempt: 1,
        }
      );
    }

    return { ok: true };
  },
});

export const listMyRequests = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAuth(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

export const listIncomingRequests = query({
  args: {},
  handler: async (ctx) => {
    const { user } = await requireAuth(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_lender", (q) => q.eq("lenderId", user._id))
      .collect();
    return await enrichLoans(ctx, loans);
  },
});

/**
 * RBAC: Admin-only view of all loans across the neighborhood + recent automation error logs.
 */
export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);

    const [loans, errorEvents] = await Promise.all([
      ctx.db.query("loans").collect(),
      ctx.db
        .query("automationEvents")
        .withIndex("by_workflow", (q) => q.eq("workflow", "error_handler"))
        .collect(),
    ]);

    const enrichedLoans = await enrichLoans(ctx, loans);
    const recentErrors = errorEvents
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 10)
      .map((e) => ({
        _id: e._id,
        eventType: e.eventType,
        summary: e.summary,
        errorMessage: e.errorMessage ?? null,
        updatedAt: e.updatedAt,
      }));

    return {
      loans: enrichedLoans,
      recentErrors,
    };
  },
});
