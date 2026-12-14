"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Pencil, Plus, Trash2, Wrench } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CATEGORY_LABELS, CONDITION_LABELS } from "@/lib/constants";
import { extractErrorMessage } from "@/lib/format";
import type { EditableTool } from "./tool-form-dialog";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
} from "./ui-primitives";

export function MyListingsTab({
  onCreateTool,
  onEditTool,
}: {
  onCreateTool: () => void;
  onEditTool: (tool: EditableTool) => void;
}) {
  const myTools = useQuery(api.tools.listMine);
  const removeTool = useMutation(api.tools.remove);
  const [deletingId, setDeletingId] = useState<Id<"tools"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete(toolId: Id<"tools">, name: string) {
    if (
      !window.confirm(
        `Delete "${name}"? Any pending requests on this tool will be automatically declined.`
      )
    ) {
      return;
    }
    setError(null);
    setDeletingId(toolId);
    try {
      await removeTool({ toolId });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setDeletingId(null);
    }
  }

  if (myTools === undefined) {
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

  if (myTools.length === 0) {
    return (
      <EmptyState
        icon={<Wrench className="h-5 w-5" />}
        title="You haven’t listed any tools yet"
        description="Got a drill, ladder, tent, or kitchen gadget gathering dust? Share it with your neighbors."
        action={
          <Button size="sm" onClick={onCreateTool}>
            <Plus className="h-3.5 w-3.5" />
            List your first tool
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {error && <AlertBanner message={error} onDismiss={() => setError(null)} />}

      <div className="space-y-3">
        {myTools.map((tool) => (
          <Card
            key={tool._id}
            className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold text-stone-900">
                  {tool.name}
                </h3>
                <Badge tone="brand">{CATEGORY_LABELS[tool.category]}</Badge>
                <Badge tone="neutral">{CONDITION_LABELS[tool.condition]}</Badge>
                {tool.availabilityStatus === "available" ? (
                  <Badge tone="green">Available</Badge>
                ) : (
                  <Badge tone="amber">Currently loaned</Badge>
                )}
                {tool.pendingRequestsCount > 0 && (
                  <Badge tone="amber">
                    {tool.pendingRequestsCount} pending{" "}
                    {tool.pendingRequestsCount === 1 ? "request" : "requests"}
                  </Badge>
                )}
              </div>
              <p className="mt-1.5 text-sm text-stone-600">{tool.description}</p>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  onEditTool({
                    _id: tool._id,
                    name: tool.name,
                    category: tool.category,
                    condition: tool.condition,
                    description: tool.description,
                  })
                }
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </Button>
              <Button
                size="sm"
                variant="danger"
                disabled={deletingId === tool._id}
                onClick={() => handleDelete(tool._id, tool.name)}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
