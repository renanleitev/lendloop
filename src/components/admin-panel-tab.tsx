"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Shield,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CATEGORY_LABELS, LOAN_STATUS_META } from "@/lib/constants";
import {
  extractErrorMessage,
  formatDateRange,
  formatRelativeTime,
} from "@/lib/format";
import { AutomationBadge } from "./automation-badge";
import { AlertBanner, Badge, Button, Card } from "./ui-primitives";

export function AdminPanelTab() {
  const adminLoansData = useQuery(api.loans.listAllForAdmin);
  const users = useQuery(api.users.listForAdmin);
  const allTools = useQuery(api.tools.listAll, {});

  const setTrustedLender = useMutation(api.users.setTrustedLender);
  const removeTool = useMutation(api.tools.remove);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggleTrusted(userId: Id<"users">, next: boolean) {
    setError(null);
    setBusyKey(`trust:${userId}`);
    try {
      await setTrustedLender({ userId, isTrustedLender: next });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveTool(toolId: Id<"tools">, name: string) {
    if (!window.confirm(`Remove listing "${name}" as administrator?`)) return;
    setError(null);
    setBusyKey(`tool:${toolId}`);
    try {
      await removeTool({ toolId });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-8">
      {error && <AlertBanner message={error} onDismiss={() => setError(null)} />}

      {/* Trusted Lender Management */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#1f5e4b]" />
          <h2 className="text-sm font-semibold tracking-tight text-stone-900">
            Neighbors & Trusted Lenders
          </h2>
        </div>

        <Card className="divide-y divide-[#f0eee9] overflow-hidden">
          {users === undefined ? (
            <div className="p-6 text-sm text-stone-400">Loading users...</div>
          ) : users.length === 0 ? (
            <div className="p-6 text-sm text-stone-500">No users yet.</div>
          ) : (
            users.map((u) => (
              <div
                key={u._id}
                className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-stone-900">
                      {u.name}
                    </span>
                    {u.role === "admin" && (
                      <Badge tone="slate">
                        <Shield className="h-3 w-3" />
                        Admin
                      </Badge>
                    )}
                    {u.isTrustedLender && (
                      <Badge tone="brand">
                        <Sparkles className="h-3 w-3" />
                        Trusted Lender
                      </Badge>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-stone-500">
                    {u.email} · {u.activeListings} listings ·{" "}
                    {u.completedLoansAsLender} completed loans
                  </p>
                </div>

                <Button
                  size="sm"
                  variant={u.isTrustedLender ? "secondary" : "primary"}
                  disabled={busyKey === `trust:${u._id}`}
                  onClick={() => toggleTrusted(u._id, !u.isTrustedLender)}
                >
                  {u.isTrustedLender
                    ? "Revoke Trusted"
                    : "Mark as Trusted Lender"}
                </Button>
              </div>
            ))
          )}
        </Card>
      </section>

      {/* All Loans */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-stone-900">
            All Neighborhood Loans
          </h2>
          {adminLoansData && (
            <span className="text-xs text-stone-500">
              {adminLoansData.loans.length} total
            </span>
          )}
        </div>

        {adminLoansData === undefined ? (
          <Card className="p-6 text-sm text-stone-400">Loading loans...</Card>
        ) : adminLoansData.loans.length === 0 ? (
          <Card className="p-6 text-sm text-stone-500">
            No loan activity recorded yet.
          </Card>
        ) : (
          <div className="space-y-3">
            {adminLoansData.loans.map((loan) => {
              const statusMeta = LOAN_STATUS_META[loan.status];
              return (
                <Card key={loan._id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-stone-900">
                        {loan.toolName}
                      </span>
                      <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                      {loan.isOverdue && <Badge tone="red">Overdue</Badge>}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-stone-500">
                      <Calendar className="h-3.5 w-3.5" />
                      {formatDateRange(loan.startDate, loan.endDate)}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-stone-600">
                    Lender: <strong>{loan.lenderName}</strong> → Borrower:{" "}
                    <strong>{loan.borrowerName}</strong>
                  </p>
                  <AutomationBadge
                    lastReminderSentAt={loan.lastReminderSentAt}
                    reminderCount={loan.reminderCount}
                    recentAutomation={loan.recentAutomation}
                  />
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Listing Moderation */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-stone-900">
            All Active Listings (Moderation)
          </h2>
          {allTools && (
            <span className="text-xs text-stone-500">
              {allTools.length} active
            </span>
          )}
        </div>

        <Card className="divide-y divide-[#f0eee9] overflow-hidden">
          {allTools === undefined ? (
            <div className="p-6 text-sm text-stone-400">Loading tools...</div>
          ) : allTools.length === 0 ? (
            <div className="p-6 text-sm text-stone-500">No active listings.</div>
          ) : (
            allTools.map((tool) => (
              <div
                key={tool._id}
                className="flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-stone-900">
                      {tool.name}
                    </span>
                    <Badge tone="brand">{CATEGORY_LABELS[tool.category]}</Badge>
                    <span className="text-xs text-stone-500">
                      by {tool.ownerDisplayName}
                    </span>
                  </div>
                </div>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyKey === `tool:${tool._id}`}
                  onClick={() => handleRemoveTool(tool._id, tool.name)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              </div>
            ))
          )}
        </Card>
      </section>

      {/* n8n Automation Error Telemetry */}
      {adminLoansData && adminLoansData.recentErrors.length > 0 && (
        <section>
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600" />
            <h2 className="text-sm font-semibold tracking-tight text-stone-900">
              Recent n8n Error Workflow Alerts
            </h2>
          </div>
          <Card className="divide-y divide-red-100 border-red-200/80">
            {adminLoansData.recentErrors.map((err) => (
              <div key={err._id} className="p-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-red-800">
                    {err.summary}
                  </span>
                  <span className="text-stone-400">
                    {formatRelativeTime(err.updatedAt)}
                  </span>
                </div>
                {err.errorMessage && (
                  <p className="mt-1 font-mono text-[11px] text-red-700">
                    {err.errorMessage}
                  </p>
                )}
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
