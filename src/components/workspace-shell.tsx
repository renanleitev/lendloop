"use client";

import { useAuth } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import { useState } from "react";
import {
  HandHelping,
  Inbox,
  LayoutGrid,
  Shield,
  Wrench,
} from "lucide-react";
import { api } from "@convex/_generated/api";
import { cn } from "@/lib/utils";
import { AdminPanelTab } from "./admin-panel-tab";
import { BorrowDialog, type BorrowableTool } from "./borrow-dialog";
import { BrowseToolsTab } from "./browse-tools-tab";
import { IncomingRequestsTab } from "./incoming-requests-tab";
import { MyListingsTab } from "./my-listings-tab";
import { MyRequestsTab } from "./my-requests-tab";
import { WorkspaceNavbar } from "./navbar";
import { ToolFormDialog, type EditableTool } from "./tool-form-dialog";
import { AlertBanner } from "./ui-primitives";

type TabId = "browse" | "listings" | "my-requests" | "incoming" | "admin";

export function WorkspaceShell() {
  const { isSignedIn } = useAuth();
  const { isAuthenticated, isLoading: isConvexAuthLoading } = useConvexAuth();
  const me = useQuery(api.users.getMe, isAuthenticated ? {} : "skip");
  const incomingRequests = useQuery(
    api.loans.listIncomingRequests,
    isAuthenticated && me ? {} : "skip"
  );

  const [activeTab, setActiveTab] = useState<TabId>("browse");
  const [toolDialogOpen, setToolDialogOpen] = useState(false);
  const [editingTool, setEditingTool] = useState<EditableTool | null>(null);
  const [borrowTarget, setBorrowTarget] = useState<BorrowableTool | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const pendingIncomingCount = (incomingRequests ?? []).filter(
    (r) => r.status === "pending"
  ).length;

  const isAdmin = me?.role === "admin";

  function openCreateDialog() {
    setEditingTool(null);
    setToolDialogOpen(true);
  }

  function openEditDialog(tool: EditableTool) {
    setEditingTool(tool);
    setToolDialogOpen(true);
  }

  const tabs: Array<{
    id: TabId;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number;
  }> = [
    { id: "browse", label: "Browse tools", icon: LayoutGrid },
    { id: "listings", label: "My listings", icon: Wrench },
    { id: "my-requests", label: "My requests", icon: Inbox },
    {
      id: "incoming",
      label: "Incoming requests",
      icon: HandHelping,
      badge: pendingIncomingCount > 0 ? pendingIncomingCount : undefined,
    },
    ...(isAdmin
      ? [{ id: "admin" as const, label: "Admin", icon: Shield }]
      : []),
  ];

  return (
    <div className="min-h-screen bg-[#fafaf8]">
      <WorkspaceNavbar
        role={me?.role}
        isTrustedLender={me?.isTrustedLender}
        onNewTool={openCreateDialog}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {banner && (
          <div className="mb-6">
            <AlertBanner
              tone="info"
              message={banner}
              onDismiss={() => setBanner(null)}
            />
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="mb-6 flex items-center gap-1 overflow-x-auto border-b border-[#e7e5e0] pb-px">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "relative inline-flex shrink-0 items-center gap-2 border-b-2 px-3.5 py-2.5 text-sm font-medium transition-colors",
                  isActive
                    ? "border-[#1f5e4b] text-[#1f5e4b]"
                    : "border-transparent text-stone-500 hover:text-stone-800"
                )}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span className="rounded-full bg-[#1f5e4b] px-1.5 py-0.5 text-[11px] font-semibold leading-none text-white">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Profile Hydration Guard */}
        {isSignedIn && !isConvexAuthLoading && !isAuthenticated ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-950">
            <p className="font-semibold">
              Convex could not verify your Clerk session token
            </p>
            <p className="mt-1.5 leading-relaxed text-amber-900">
              In your Clerk Dashboard, go to <strong>JWT Templates</strong> (or{" "}
              <strong>Configure → Sessions → JWT templates</strong>) and create a
              template named <code className="rounded bg-amber-100 px-1.5 py-0.5 text-xs">convex</code>{" "}
              using the built-in <strong>Convex</strong> preset, then refresh this page.
            </p>
          </div>
        ) : me === undefined || me === null ? (
          <div className="rounded-xl border border-[#e7e5e0] bg-white p-8 text-center text-sm text-stone-500">
            Setting up your neighbor profile...
          </div>
        ) : (
          <>
            {activeTab === "browse" && (
              <BrowseToolsTab
                isAdmin={isAdmin}
                onBorrow={(tool) => setBorrowTarget(tool)}
                onCreateTool={openCreateDialog}
              />
            )}
            {activeTab === "listings" && (
              <MyListingsTab
                onCreateTool={openCreateDialog}
                onEditTool={openEditDialog}
              />
            )}
            {activeTab === "my-requests" && <MyRequestsTab />}
            {activeTab === "incoming" && <IncomingRequestsTab />}
            {activeTab === "admin" && isAdmin && <AdminPanelTab />}
          </>
        )}
      </main>

      <ToolFormDialog
        open={toolDialogOpen}
        onClose={() => {
          setToolDialogOpen(false);
          setEditingTool(null);
        }}
        initialTool={editingTool}
      />

      <BorrowDialog
        tool={borrowTarget}
        onClose={() => setBorrowTarget(null)}
        onSuccess={() => {
          setBanner(
            "Borrow request sent! The lender will be notified automatically."
          );
          setActiveTab("my-requests");
        }}
      />
    </div>
  );
}
