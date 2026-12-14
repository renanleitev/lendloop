import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifyWebhookSignature,
} from "./lib/crypto";

const http = httpRouter();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

async function authenticateInboundN8nRequest(
  request: Request,
  rawBody: string
): Promise<{ ok: true } | { ok: false; response: Response }> {
  const secret = process.env.N8N_TO_CONVEX_HMAC_SECRET ?? "";
  const url = new URL(request.url);

  const verification = await verifyWebhookSignature({
    secret,
    timestampHeader: request.headers.get(TIMESTAMP_HEADER),
    signatureHeader: request.headers.get(SIGNATURE_HEADER),
    method: request.method,
    path: url.pathname,
    body: rawBody,
  });

  if (!verification.ok) {
    return {
      ok: false,
      response: jsonResponse(
        { error: "Unauthorized", reason: verification.reason },
        401
      ),
    };
  }

  return { ok: true };
}

/**
 * GET /api/automation/overdue-loans
 * Called daily by the n8n Overdue Reminders workflow.
 * Protected by HMAC-SHA256 signature + 5-minute replay window.
 */
http.route({
  path: "/api/automation/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const auth = await authenticateInboundN8nRequest(request, "");
    if (!auth.ok) return auth.response;

    const result = await ctx.runQuery(
      internal.automation.getOverdueLoansForAutomation,
      {}
    );
    return jsonResponse(result, 200);
  }),
});

/**
 * POST /api/automation/reminder-status
 * Idempotent write-back from n8n after attempting an overdue reminder.
 */
http.route({
  path: "/api/automation/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const auth = await authenticateInboundN8nRequest(request, rawBody);
    if (!auth.ok) return auth.response;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    const { loanId, idempotencyKey, status, channel, errorMessage } = payload;
    if (
      typeof loanId !== "string" ||
      typeof idempotencyKey !== "string" ||
      (status !== "sent" && status !== "failed")
    ) {
      return jsonResponse(
        {
          error:
            "Required fields: loanId (string), idempotencyKey (string), status ('sent' | 'failed')",
        },
        400
      );
    }

    const result = await ctx.runMutation(
      internal.automation.recordReminderStatus,
      {
        loanId: loanId as Id<"loans">,
        idempotencyKey,
        status,
        channel: typeof channel === "string" ? channel : undefined,
        errorMessage:
          typeof errorMessage === "string" ? errorMessage : undefined,
      }
    );

    if (!result.ok) {
      return jsonResponse({ error: result.error }, 404);
    }

    return jsonResponse(result, 200);
  }),
});

/**
 * POST /api/automation/notification-status
 * Idempotent delivery confirmation from n8n Request Notification workflow.
 */
http.route({
  path: "/api/automation/notification-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const auth = await authenticateInboundN8nRequest(request, rawBody);
    if (!auth.ok) return auth.response;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    const { idempotencyKey, loanId, eventType, status, channel, errorMessage } =
      payload;
    if (
      typeof idempotencyKey !== "string" ||
      typeof eventType !== "string" ||
      (status !== "sent" && status !== "failed")
    ) {
      return jsonResponse(
        {
          error:
            "Required fields: idempotencyKey, eventType, status ('sent' | 'failed')",
        },
        400
      );
    }

    const result = await ctx.runMutation(
      internal.automation.recordNotificationStatus,
      {
        idempotencyKey,
        loanId: typeof loanId === "string" ? (loanId as Id<"loans">) : undefined,
        eventType,
        status,
        channel: typeof channel === "string" ? channel : undefined,
        errorMessage:
          typeof errorMessage === "string" ? errorMessage : undefined,
      }
    );

    return jsonResponse(result, 200);
  }),
});

/**
 * POST /api/automation/error-log
 * Signed error telemetry from the n8n Error Workflow so failures are persisted
 * and visible in the Admin dashboard.
 */
http.route({
  path: "/api/automation/error-log",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    const auth = await authenticateInboundN8nRequest(request, rawBody);
    if (!auth.ok) return auth.response;

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return jsonResponse({ error: "Invalid JSON payload" }, 400);
    }

    const { idempotencyKey, workflowName, executionId, failedNode, errorMessage } =
      payload;

    if (
      typeof idempotencyKey !== "string" ||
      typeof workflowName !== "string" ||
      typeof executionId !== "string" ||
      typeof errorMessage !== "string"
    ) {
      return jsonResponse(
        {
          error:
            "Required fields: idempotencyKey, workflowName, executionId, errorMessage",
        },
        400
      );
    }

    const result = await ctx.runMutation(
      internal.automation.recordWorkflowError,
      {
        idempotencyKey,
        workflowName,
        executionId,
        failedNode: typeof failedNode === "string" ? failedNode : undefined,
        errorMessage,
      }
    );

    return jsonResponse(result, 200);
  }),
});

export default http;
