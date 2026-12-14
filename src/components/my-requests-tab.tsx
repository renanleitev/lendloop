"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Calendar, Inbox, Sparkles, XCircle } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { LOAN_STATUS_META } from "@/lib/constants";
import { extractErrorMessage, formatDateRange } from "@/lib/format";
import { AutomationBadge } from "./automation-badge";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
} from "./ui-primitives";

export function MyRequestsTab() {
  const requests = useQuery(api.loans.listMyRequests);
  const cancelRequest = useMutation(api.loans.cancel);
  const [busyId, setBusyId] = useState<Id<"loans"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCancel(loanId: Id<"loans">) {
    setError(null);
    setBusyId(loanId);
    try {
      await cancelRequest({ loanId });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (requests === undefined) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="h-28 animate-pulse rounded-xl border border-[#e7e5e0] bg-white"
          />
        ))}
      </div>
    );
  }

  if (requests.length === 0) {
    return (
      <EmptyState
        icon={<Inbox className="h-5 w-5" />}
        title="No borrow requests yet"
        description="Browse available neighborhood tools and request dates whenever you need something."
      />
    );
  }

  return (
    <div className="space-y-4">
      {error && <AlertBanner message={error} onDismiss={() => setError(null)} />}

      <div className="space-y-3">
        {requests.map((loan) => {
          const statusMeta = LOAN_STATUS_META[loan.status];
          return (
            <Card key={loan._id} className="p-5">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-semibold text-stone-900">
                      {loan.toolName}
                    </h3>
                    <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                    {loan.isOverdue && <Badge tone="red">Overdue</Badge>}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-stone-600">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-stone-400" />
                      {formatDateRange(loan.startDate, loan.endDate)}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      Lender:{" "}
                      <strong className="font-medium text-stone-800">
                        {loan.lenderName}
                      </strong>
                      {loan.lenderIsTrusted && (
                        <Sparkles
                          className="h-3.5 w-3.5 text-[#1f5e4b]"
                          aria-label="Trusted Lender"
                        />
                      )}
                    </span>
                  </div>

                  {loan.note && (
                    <p className="mt-2 text-xs text-stone-500 italic">
                      “{loan.note}”
                    </p>
                  )}

                  <AutomationBadge
                    lastReminderSentAt={loan.lastReminderSentAt}
                    reminderCount={loan.reminderCount}
                    recentAutomation={loan.recentAutomation}
                  />
                </div>

                {loan.status === "pending" && (
                  <div className="shrink-0">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === loan._id}
                      onClick={() => handleCancel(loan._id)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Cancel request
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
