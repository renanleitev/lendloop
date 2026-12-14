"use client";

import { useMutation } from "convex/react";
import { useEffect, useState, type FormEvent } from "react";
import { Calendar } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  extractErrorMessage,
  formatDateRange,
  getFutureInputDate,
  getTodayInputDate,
} from "@/lib/format";
import { AlertBanner, Button, Modal } from "./ui-primitives";

export type BorrowableTool = {
  _id: Id<"tools">;
  name: string;
  ownerDisplayName: string;
  reservedRanges: Array<{ startDate: string; endDate: string }>;
};

export function BorrowDialog({
  tool,
  onClose,
  onSuccess,
}: {
  tool: BorrowableTool | null;
  onClose: () => void;
  onSuccess: () => void;
}) {
  const requestBorrow = useMutation(api.loans.requestBorrow);
  const [startDate, setStartDate] = useState(getTodayInputDate());
  const [endDate, setEndDate] = useState(getFutureInputDate(2));
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tool) return;
    setStartDate(getTodayInputDate());
    setEndDate(getFutureInputDate(2));
    setNote("");
    setError(null);
  }, [tool]);

  async function handleSubmit(e: FormEvent) {
    if (!tool) return;
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await requestBorrow({
        toolId: tool._id,
        startDate,
        endDate,
        note: note.trim() || undefined,
      });
      onSuccess();
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const today = getTodayInputDate();

  return (
    <Modal
      open={Boolean(tool)}
      onClose={onClose}
      title={tool ? `Borrow ${tool.name}` : "Request to borrow"}
      subtitle={
        tool
          ? `Owned by ${tool.ownerDisplayName}. They’ll be notified automatically.`
          : undefined
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AlertBanner message={error} onDismiss={() => setError(null)} />}

        {tool && tool.reservedRanges.length > 0 && (
          <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
            <p className="flex items-center gap-1.5 font-medium">
              <Calendar className="h-3.5 w-3.5" />
              Already reserved dates:
            </p>
            <ul className="mt-1 list-inside list-disc space-y-0.5 text-amber-800">
              {tool.reservedRanges.map((r, i) => (
                <li key={i}>{formatDateRange(r.startDate, r.endDate)}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="borrow-start"
              className="block text-xs font-medium text-stone-700"
            >
              Start date
            </label>
            <input
              id="borrow-start"
              type="date"
              required
              min={today}
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                if (e.target.value > endDate) {
                  setEndDate(e.target.value);
                }
              }}
              className="mt-1.5 w-full rounded-lg border border-[#e7e5e0] bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#1f5e4b] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="borrow-end"
              className="block text-xs font-medium text-stone-700"
            >
              Return date
            </label>
            <input
              id="borrow-end"
              type="date"
              required
              min={startDate || today}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-[#e7e5e0] bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#1f5e4b] focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="borrow-note"
            className="block text-xs font-medium text-stone-700"
          >
            Short note to lender{" "}
            <span className="font-normal text-stone-400">(optional)</span>
          </label>
          <textarea
            id="borrow-note"
            rows={2}
            maxLength={240}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="e.g. Hanging a couple of bookshelves this weekend, can pick up Friday evening."
            className="mt-1.5 w-full rounded-lg border border-[#e7e5e0] bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#1f5e4b] focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? "Sending request..." : "Send borrow request"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
