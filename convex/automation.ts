import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import {
  IDEMPOTENCY_HEADER,
  SIGNATURE_HEADER,
  signWebhookPayload,
  TIMESTAMP_HEADER,
} from "./lib/crypto";
import { daysBetweenIsoDates, sanitizeText, todayIsoDate } from "./lib/validation";

const MAX_DISPATCH_ATTEMPTS = 3;

const EVENT_SENT_SUMMARIES: Record<string, string> = {
  "loan.requested": "Request notification sent to lender",
  "loan.approved": "Approval notification sent to borrower",
  "loan.declined": "Decline notification sent to borrower",
  "loan.returned": "Return confirmation sent to borrower",
};

/**
 * Updates an automationEvent record after an outbound dispatch attempt.
 */
export const updateDispatchStatus = internalMutation({
  args: {
    idempotencyKey: v.string(),
    status: v.union(v.literal("queued"), v.literal("sent"), v.literal("failed")),
    attempts: v.number(),
    summary: v.string(),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (!existing) return;

    // Never downgrade a confirmed "sent" event on a late retry callback
    if (existing.status === "sent" && args.status !== "sent") {
      return;
    }

    await ctx.db.patch(existing._id, {
      status: args.status,
      attempts: Math.max(existing.attempts, args.attempts),
      summary: args.summary,
      errorMessage: args.errorMessage,
      updatedAt: Date.now(),
    });
  },
});

/**
 * Outbound Convex -> n8n Request Notification Webhook Dispatcher.
 *
 * Security & Reliability:
 * - Minimized payload: only fields required to notify the recipient.
 * - Signed with HMAC-SHA256 using `CONVEX_TO_N8N_HMAC_SECRET` + Unix timestamp.
 * - Includes deterministic `X-LendLoop-Idempotency-Key` header.
 * - Retries transient failures via Convex scheduler with exponential backoff
 *   (2s, 6s) and records terminal failures visibly in `automationEvents`.
 */
export const dispatchRequestNotification = internalAction({
  args: {
    eventId: v.string(),
    eventType: v.string(),
    loanId: v.id("loans"),
    toolName: v.string(),
    status: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    recipientEmail: v.string(),
    recipientName: v.string(),
    actorName: v.string(),
    attempt: v.number(),
  },
  handler: async (ctx, args) => {
    const webhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;
    const secret = process.env.CONVEX_TO_N8N_HMAC_SECRET;

    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.automation.updateDispatchStatus, {
        idempotencyKey: args.eventId,
        status: "failed",
        attempts: args.attempt,
        summary: "Notification skipped (n8n webhook not configured)",
        errorMessage: !webhookUrl
          ? "N8N_REQUEST_WEBHOOK_URL is not set in Convex environment"
          : "CONVEX_TO_N8N_HMAC_SECRET is not set in Convex environment",
      });
      return;
    }

    // Minimal payload — no full user records, Clerk IDs, or unrelated metadata
    const payload = {
      eventId: args.eventId,
      eventType: args.eventType,
      loanId: args.loanId,
      toolName: args.toolName,
      status: args.status,
      startDate: args.startDate,
      endDate: args.endDate,
      recipientEmail: args.recipientEmail,
      recipientName: args.recipientName,
      actorName: args.actorName,
    };

    const body = JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const url = new URL(webhookUrl);
    const signature = await signWebhookPayload({
      secret,
      timestamp,
      method: "POST",
      path: url.pathname,
      body,
    });

    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: signature,
          [IDEMPOTENCY_HEADER]: args.eventId,
        },
        body,
        signal: AbortSignal.timeout(10_000),
      });

      if (response.ok) {
        await ctx.runMutation(internal.automation.updateDispatchStatus, {
          idempotencyKey: args.eventId,
          status: "sent",
          attempts: args.attempt,
          summary:
            EVENT_SENT_SUMMARIES[args.eventType] ?? "Notification sent via n8n",
        });
        return;
      }

      const errorText = sanitizeText(await response.text(), 200);
      throw new Error(`n8n webhook returned HTTP ${response.status}: ${errorText}`);
    } catch (err) {
      const message =
        err instanceof Error ? sanitizeText(err.message, 200) : "Unknown error";

      if (args.attempt < MAX_DISPATCH_ATTEMPTS) {
        const delayMs = 2_000 * Math.pow(3, args.attempt - 1);
        await ctx.runMutation(internal.automation.updateDispatchStatus, {
          idempotencyKey: args.eventId,
          status: "queued",
          attempts: args.attempt,
          summary: `Retrying notification (attempt ${args.attempt + 1}/${MAX_DISPATCH_ATTEMPTS})`,
          errorMessage: message,
        });
        await ctx.scheduler.runAfter(
          delayMs,
          internal.automation.dispatchRequestNotification,
          {
            ...args,
            attempt: args.attempt + 1,
          }
        );
        return;
      }

      await ctx.runMutation(internal.automation.updateDispatchStatus, {
        idempotencyKey: args.eventId,
        status: "failed",
        attempts: args.attempt,
        summary: "Notification delivery failed after retries",
        errorMessage: message,
      });
    }
  },
});

/**
 * Returns currently overdue approved loans for the daily n8n Overdue Reminders
 * workflow.
 *
 * Data minimization & idempotency:
 * - Only returns fields strictly required to compose and deliver a reminder.
 * - Excludes loans that already have a confirmed reminder sent today
 *   (keyed by `overdue:${loanId}:${todayIso}`), preventing duplicate sends
 *   if the workflow is retried on the same day.
 */
export const getOverdueLoansForAutomation = internalQuery({
  args: {
    asOfDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const today = args.asOfDate ?? todayIsoDate();

    const overdueLoans = await ctx.db
      .query("loans")
      .withIndex("by_status_endDate", (q) =>
        q.eq("status", "approved").lt("endDate", today)
      )
      .collect();

    const results: Array<{
      loanId: string;
      idempotencyKey: string;
      toolName: string;
      startDate: string;
      endDate: string;
      daysOverdue: number;
      borrowerName: string;
      borrowerEmail: string;
      lenderName: string;
    }> = [];

    for (const loan of overdueLoans) {
      const idempotencyKey = `overdue:${loan._id}:${today}`;

      // Skip if today's reminder was already successfully recorded
      const existingEvent = await ctx.db
        .query("automationEvents")
        .withIndex("by_idempotencyKey", (q) =>
          q.eq("idempotencyKey", idempotencyKey)
        )
        .unique();

      if (existingEvent?.status === "sent") {
        continue;
      }

      const [borrower, lender] = await Promise.all([
        ctx.db.get(loan.borrowerId),
        ctx.db.get(loan.lenderId),
      ]);

      if (!borrower?.email) {
        continue;
      }

      results.push({
        loanId: loan._id,
        idempotencyKey,
        toolName: loan.toolNameSnapshot,
        startDate: loan.startDate,
        endDate: loan.endDate,
        daysOverdue: Math.max(1, daysBetweenIsoDates(loan.endDate, today)),
        borrowerName: borrower.name,
        borrowerEmail: borrower.email,
        lenderName: lender?.name ?? "Your neighbor",
      });
    }

    return {
      date: today,
      count: results.length,
      loans: results,
    };
  },
});

/**
 * Idempotent write-back from n8n Overdue Reminders workflow.
 * Repeated calls with the same `idempotencyKey` after a `sent` status are
 * safely deduplicated without duplicating records or incrementing `reminderCount`.
 */
export const recordReminderStatus = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) {
      return { ok: false as const, error: "Loan not found" };
    }

    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing?.status === "sent") {
      return {
        ok: true as const,
        deduplicated: true,
        eventId: existing._id,
      };
    }

    const now = Date.now();
    const channel = sanitizeText(args.channel ?? "email", 40) || "email";
    const summary =
      args.status === "sent"
        ? "Overdue reminder sent"
        : "Overdue reminder failed";
    const errorMessage = args.errorMessage
      ? sanitizeText(args.errorMessage, 240)
      : undefined;

    let eventId;
    if (existing) {
      await ctx.db.patch(existing._id, {
        status: args.status,
        channel,
        summary,
        attempts: existing.attempts + 1,
        errorMessage,
        updatedAt: now,
      });
      eventId = existing._id;
    } else {
      eventId = await ctx.db.insert("automationEvents", {
        idempotencyKey: args.idempotencyKey,
        loanId: args.loanId,
        workflow: "overdue_reminder",
        eventType: "loan.overdue_reminder",
        status: args.status,
        channel,
        summary,
        attempts: 1,
        errorMessage,
        createdAt: now,
        updatedAt: now,
      });
    }

    if (args.status === "sent") {
      await ctx.db.patch(loan._id, {
        lastReminderSentAt: now,
        reminderCount: loan.reminderCount + 1,
        updatedAt: now,
      });
    }

    return {
      ok: true as const,
      deduplicated: false,
      eventId,
    };
  },
});

/**
 * Idempotent confirmation write-back from n8n Request Notification workflow.
 */
export const recordNotificationStatus = internalMutation({
  args: {
    idempotencyKey: v.string(),
    loanId: v.optional(v.id("loans")),
    eventType: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed")),
    channel: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing?.status === "sent" && args.status === "sent") {
      return { ok: true as const, deduplicated: true };
    }

    const now = Date.now();
    const channel = sanitizeText(args.channel ?? "email", 40) || "email";
    const summary =
      args.status === "sent"
        ? EVENT_SENT_SUMMARIES[args.eventType] ?? "Notification delivered"
        : "Notification delivery failed in n8n";

    if (existing) {
      await ctx.db.patch(existing._id, {
        status: args.status,
        channel,
        summary,
        errorMessage: args.errorMessage
          ? sanitizeText(args.errorMessage, 240)
          : undefined,
        updatedAt: now,
      });
      return { ok: true as const, deduplicated: false };
    }

    await ctx.db.insert("automationEvents", {
      idempotencyKey: args.idempotencyKey,
      loanId: args.loanId,
      workflow: "request_notification",
      eventType: sanitizeText(args.eventType, 60),
      status: args.status,
      channel,
      summary,
      attempts: 1,
      errorMessage: args.errorMessage
        ? sanitizeText(args.errorMessage, 240)
        : undefined,
      createdAt: now,
      updatedAt: now,
    });

    return { ok: true as const, deduplicated: false };
  },
});

/**
 * Idempotent error log write-back from n8n's Error Workflow so failed runs
 * are surfaced visibly in the Admin dashboard and never fail silently.
 */
export const recordWorkflowError = internalMutation({
  args: {
    idempotencyKey: v.string(),
    workflowName: v.string(),
    executionId: v.string(),
    failedNode: v.optional(v.string()),
    errorMessage: v.string(),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_idempotencyKey", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey)
      )
      .unique();

    if (existing) {
      return { ok: true as const, deduplicated: true };
    }

    const now = Date.now();
    const safeWorkflow = sanitizeText(args.workflowName, 80);
    const safeNode = args.failedNode
      ? sanitizeText(args.failedNode, 80)
      : "unknown node";
    const safeExec = sanitizeText(args.executionId, 60);

    await ctx.db.insert("automationEvents", {
      idempotencyKey: args.idempotencyKey,
      workflow: "error_handler",
      eventType: `n8n.error:${safeWorkflow}`,
      status: "failed",
      channel: "n8n_error_workflow",
      summary: `${safeWorkflow} failed at ${safeNode} (exec ${safeExec})`,
      attempts: 1,
      errorMessage: sanitizeText(args.errorMessage, 300),
      createdAt: now,
      updatedAt: now,
    });

    return { ok: true as const, deduplicated: false };
  },
});
