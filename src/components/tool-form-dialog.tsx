"use client";

import { useMutation } from "convex/react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { ToolCategory, ToolCondition } from "@convex/lib/constants";
import { CATEGORY_OPTIONS, CONDITION_OPTIONS } from "@/lib/constants";
import { extractErrorMessage } from "@/lib/format";
import { AlertBanner, Button, Modal } from "./ui-primitives";

export type EditableTool = {
  _id: Id<"tools">;
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
};

export function ToolFormDialog({
  open,
  onClose,
  initialTool,
}: {
  open: boolean;
  onClose: () => void;
  initialTool?: EditableTool | null;
}) {
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);

  const [name, setName] = useState("");
  const [category, setCategory] = useState<ToolCategory>("power_tools");
  const [condition, setCondition] = useState<ToolCondition>("good");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    if (initialTool) {
      setName(initialTool.name);
      setCategory(initialTool.category);
      setCondition(initialTool.condition);
      setDescription(initialTool.description);
    } else {
      setName("");
      setCategory("power_tools");
      setCondition("good");
      setDescription("");
    }
    setError(null);
  }, [open, initialTool]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (initialTool) {
        await updateTool({
          toolId: initialTool._id,
          name,
          category,
          condition,
          description,
        });
      } else {
        await createTool({
          name,
          category,
          condition,
          description,
        });
      }
      onClose();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initialTool ? "Edit tool listing" : "List a tool"}
      subtitle={
        initialTool
          ? "Update details for your neighbors."
          : "Share a tool you don’t use every day with your neighborhood."
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && <AlertBanner message={error} onDismiss={() => setError(null)} />}

        <div>
          <label
            htmlFor="tool-name"
            className="block text-xs font-medium text-stone-700"
          >
            Tool name
          </label>
          <input
            id="tool-name"
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. DeWalt 20V Cordless Drill"
            className="mt-1.5 w-full rounded-lg border border-[#e7e5e0] bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#1f5e4b] focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="tool-category"
              className="block text-xs font-medium text-stone-700"
            >
              Category
            </label>
            <select
              id="tool-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as ToolCategory)}
              className="mt-1.5 w-full rounded-lg border border-[#e7e5e0] bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#1f5e4b] focus:outline-none"
            >
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="tool-condition"
              className="block text-xs font-medium text-stone-700"
            >
              Condition
            </label>
            <select
              id="tool-condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value as ToolCondition)}
              className="mt-1.5 w-full rounded-lg border border-[#e7e5e0] bg-white px-3 py-2 text-sm text-stone-900 focus:border-[#1f5e4b] focus:outline-none"
            >
              {CONDITION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} — {opt.hint}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label
            htmlFor="tool-desc"
            className="block text-xs font-medium text-stone-700"
          >
            Short description
          </label>
          <textarea
            id="tool-desc"
            required
            rows={3}
            maxLength={400}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Include accessories, battery info, or any pickup/care notes..."
            className="mt-1.5 w-full rounded-lg border border-[#e7e5e0] bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#1f5e4b] focus:outline-none"
          />
          <p className="mt-1 text-right text-[11px] text-stone-400">
            {description.length}/400
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting
              ? "Saving..."
              : initialTool
                ? "Save changes"
                : "Publish listing"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
