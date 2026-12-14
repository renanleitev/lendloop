"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { Search, Sparkles, Trash2, Wrench } from "lucide-react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { ToolCategory } from "@convex/lib/constants";
import {
  CATEGORY_LABELS,
  CATEGORY_OPTIONS,
  CONDITION_LABELS,
} from "@/lib/constants";
import { extractErrorMessage, formatIsoDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BorrowableTool } from "./borrow-dialog";
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
} from "./ui-primitives";

export function BrowseToolsTab({
  isAdmin,
  onBorrow,
  onCreateTool,
}: {
  isAdmin: boolean;
  onBorrow: (tool: BorrowableTool) => void;
  onCreateTool: () => void;
}) {
  const [selectedCategory, setSelectedCategory] = useState<
    ToolCategory | "all"
  >("all");
  const [search, setSearch] = useState("");
  const [removingId, setRemovingId] = useState<Id<"tools"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const tools = useQuery(
    api.tools.listAll,
    selectedCategory === "all" ? {} : { category: selectedCategory }
  );
  const removeTool = useMutation(api.tools.remove);

  const filteredTools = (tools ?? []).filter((tool) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      tool.name.toLowerCase().includes(q) ||
      tool.description.toLowerCase().includes(q) ||
      tool.ownerDisplayName.toLowerCase().includes(q)
    );
  });

  async function handleAdminRemove(toolId: Id<"tools">, toolName: string) {
    if (!window.confirm(`Remove "${toolName}" from LendLoop?`)) return;
    setError(null);
    setRemovingId(toolId);
    try {
      await removeTool({ toolId });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {error && <AlertBanner message={error} onDismiss={() => setError(null)} />}

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory("all")}
            className={cn(
              "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
              selectedCategory === "all"
                ? "bg-stone-900 text-white"
                : "border border-[#e7e5e0] bg-white text-stone-600 hover:bg-stone-50"
            )}
          >
            All categories
          </button>
          {CATEGORY_OPTIONS.map((cat) => (
            <button
              key={cat.value}
              type="button"
              onClick={() => setSelectedCategory(cat.value)}
              className={cn(
                "rounded-full px-3 py-1.5 text-xs font-medium transition-colors",
                selectedCategory === cat.value
                  ? "bg-stone-900 text-white"
                  : "border border-[#e7e5e0] bg-white text-stone-600 hover:bg-stone-50"
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search tools..."
            className="w-full rounded-lg border border-[#e7e5e0] bg-white py-1.5 pr-3 pl-8 text-sm text-stone-900 placeholder:text-stone-400 focus:border-[#1f5e4b] focus:outline-none"
          />
        </div>
      </div>

      {/* Tools Grid */}
      {tools === undefined ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-48 animate-pulse rounded-xl border border-[#e7e5e0] bg-white p-5"
            />
          ))}
        </div>
      ) : filteredTools.length === 0 ? (
        <EmptyState
          icon={<Wrench className="h-5 w-5" />}
          title="No matching tools"
          description={
            search || selectedCategory !== "all"
              ? "Try clearing your category filter or search query."
              : "Be the first neighbor to share a tool on LendLoop."
          }
          action={
            <Button size="sm" onClick={onCreateTool}>
              List a tool
            </Button>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredTools.map((tool) => (
            <Card key={tool._id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="brand">{CATEGORY_LABELS[tool.category]}</Badge>
                  {tool.availabilityStatus === "available" ? (
                    <Badge tone="green">Available</Badge>
                  ) : (
                    <Badge tone="amber">
                      On loan
                      {tool.currentLoanEndDate
                        ? ` until ${formatIsoDate(tool.currentLoanEndDate)}`
                        : ""}
                    </Badge>
                  )}
                </div>

                <h3 className="mt-3 text-base font-semibold tracking-tight text-stone-900">
                  {tool.name}
                </h3>
                <p className="mt-1.5 line-clamp-3 text-sm leading-relaxed text-stone-600">
                  {tool.description}
                </p>
              </div>

              <div className="mt-5 border-t border-[#f0eee9] pt-4">
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-stone-700">
                      {tool.isMine ? "Listed by you" : tool.ownerDisplayName}
                    </span>
                    {tool.ownerIsTrustedLender && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded-full bg-[#eef6f2] px-1.5 py-0.5 text-[11px] font-medium text-[#1f5e4b]"
                        title="Verified Trusted Lender"
                      >
                        <Sparkles className="h-2.5 w-2.5" />
                        Trusted
                      </span>
                    )}
                  </div>
                  <span>{CONDITION_LABELS[tool.condition]}</span>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  {tool.isMine ? (
                    <span className="w-full rounded-lg bg-stone-100 py-1.5 text-center text-xs font-medium text-stone-500">
                      Your listing
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      className="w-full"
                      onClick={() =>
                        onBorrow({
                          _id: tool._id,
                          name: tool.name,
                          ownerDisplayName: tool.ownerDisplayName,
                          reservedRanges: tool.reservedRanges,
                        })
                      }
                    >
                      Request to borrow
                    </Button>
                  )}

                  {isAdmin && !tool.isMine && (
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={removingId === tool._id}
                      onClick={() => handleAdminRemove(tool._id, tool.name)}
                      title="Admin: remove listing"
                      aria-label={`Remove ${tool.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
