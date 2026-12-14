"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import {
  Calendar,
  Check,
  CheckCheck,
  HandHelping,
  X,
} from "lucide-react";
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

export function IncomingRequestsTab() {
  const incoming = useQuery(api.loans.listIncomingRequests);
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);

  const [busyId, setBusyId] = useState<Id<"loans"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runAction(
    loanId: Id<"loans">,
    fn: () => Promise<unknown>
  ) {
    setError(null);
    setBusyId(loanId);
    try {
      await fn();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  if (incoming === undefined) {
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

  if (incoming.length === 0) {
    return (
      <EmptyState
        icon={<HandHelping className="h-5 w-5" />}
        title="No incoming borrow requests"
        description="When neighbors ask to borrow one of your listed tools, their requests will appear here."
      />
    );
  }

  return (
    <div className="space-y-4">
      {error && <AlertBanner message={error} onDismiss={() => setError(null)} />}

      <div className="space-y-3">
        {incoming.map((loan) => {
          const statusMeta = LOAN_STATUS_META[loan.status];
          const isBusy = busyId === loan._id;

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
                    <span>
                      Requested by{" "}
                      <strong className="font-medium text-stone-800">
                        {loan.borrowerName}
                      </strong>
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

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {loan.status === "pending" && (
                    <>
                      <Button
                        size="sm"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(loan._id, () => approve({ loanId: loan._id }))
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() =>
                          runAction(loan._id, () => decline({ loanId: loan._id }))
                        }
                      >
                        <X className="h-3.5 w-3.5" />
                        Decline
                      </Button>
                    </>
                  )}

                  {loan.status === "approved" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isBusy}
                      onClick={() =>
                        runAction(loan._id, () =>
                          markReturned({ loanId: loan._id })
                        )
                      }
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark as returned
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
