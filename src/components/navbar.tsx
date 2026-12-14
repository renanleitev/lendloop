"use client";

import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Plus, Repeat2, Shield, Sparkles } from "lucide-react";
import { Badge, Button } from "./ui-primitives";

export function BrandMark() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1f5e4b] text-white shadow-xs">
        <Repeat2 className="h-4 w-4" />
      </div>
      <span className="text-base font-semibold tracking-tight text-stone-900">
        LendLoop
      </span>
    </div>
  );
}

export function WorkspaceNavbar({
  role,
  isTrustedLender,
  onNewTool,
}: {
  role?: "user" | "admin";
  isTrustedLender?: boolean;
  onNewTool: () => void;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#e7e5e0] bg-[#fafaf8]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <Link href="/" className="hover:opacity-90">
            <BrandMark />
          </Link>
          <span className="hidden text-stone-300 sm:inline">/</span>
          <span className="hidden text-sm text-stone-500 sm:inline">
            Neighborhood Board
          </span>
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3">
          {role === "admin" && (
            <Badge tone="slate">
              <Shield className="h-3 w-3" />
              Admin
            </Badge>
          )}
          {isTrustedLender && (
            <Badge tone="brand">
              <Sparkles className="h-3 w-3" />
              Trusted Lender
            </Badge>
          )}

          <Button size="sm" onClick={onNewTool}>
            <Plus className="h-3.5 w-3.5" />
            <span>List a tool</span>
          </Button>

          <div className="pl-1">
            <UserButton />
          </div>
        </div>
      </div>
    </header>
  );
}
