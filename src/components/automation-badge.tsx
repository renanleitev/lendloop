"use client";

import { AlertTriangle, Bell, CheckCircle2, Clock } from "lucide-react";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export type AutomationActivityItem = {
  workflow: "request_notification" | "overdue_reminder" | "error_handler";
  eventType: string;
  status: "queued" | "sent" | "failed";
  summary: string;
  updatedAt: number;
};

/**
 * Displays recent n8n automation activity on a loan card
 * (e.g., "Overdue reminder sent 2 days ago" or "Approval notification sent 5 minutes ago").
 */
export function AutomationBadge({
  lastReminderSentAt,
  reminderCount,
  recentAutomation,
}: {
  lastReminderSentAt: number | null;
  reminderCount: number;
  recentAutomation: AutomationActivityItem[];
}) {
  const latest = recentAutomation[0];

  if (!latest && !lastReminderSentAt) {
    return null;
  }

  // Prioritize showing overdue reminder status if a reminder was sent
  if (lastReminderSentAt) {
    return (
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-800 ring-1 ring-amber-200/70">
          <Bell className="h-3 w-3 shrink-0" />
          Reminder sent {formatRelativeTime(lastReminderSentAt)}
          {reminderCount > 1 ? ` (${reminderCount} total)` : ""}
        </span>
        {latest && latest.workflow !== "overdue_reminder" && (
          <EventPill event={latest} />
        )}
      </div>
    );
  }

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-2">
      <EventPill event={latest} />
    </div>
  );
}

function EventPill({ event }: { event: AutomationActivityItem }) {
  const Icon =
    event.status === "sent"
      ? CheckCircle2
      : event.status === "failed"
        ? AlertTriangle
        : Clock;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs",
        event.status === "sent" &&
          "bg-stone-100 text-stone-600 ring-1 ring-stone-200/70",
        event.status === "queued" &&
          "bg-stone-100 text-stone-500 ring-1 ring-stone-200/70",
        event.status === "failed" &&
          "bg-red-50 text-red-700 ring-1 ring-red-200/70"
      )}
    >
      <Icon className="h-3 w-3 shrink-0" />
      <span>
        {event.summary} · {formatRelativeTime(event.updatedAt)}
      </span>
    </span>
  );
}
