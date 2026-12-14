"use client";

import Link from "next/link";
import { SignInButton, useAuth } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import { ArrowRight, Lock, Wrench } from "lucide-react";
import { api } from "@convex/_generated/api";
import { CATEGORY_LABELS } from "@/lib/constants";
import { BrandMark } from "./navbar";
import { Badge, Button, Card } from "./ui-primitives";

function LivePublicCatalog() {
  const { isSignedIn } = useAuth();
  const publicTools = useQuery(api.tools.listPublic);

  return (
    <div className="min-h-screen bg-[#fafaf8]">
      <header className="border-b border-[#e7e5e0] bg-white/80 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <BrandMark />
          <div>
            {isSignedIn ? (
              <Link href="/board">
                <Button size="sm">
                  Open Board
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </Link>
            ) : (
              <SignInButton mode="redirect" forceRedirectUrl="/board">
                <Button size="sm">Sign in to lend or borrow</Button>
              </SignInButton>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-14 sm:px-6 sm:py-20">
        {/* Hero */}
        <section className="max-w-2xl">
          <p className="text-xs font-semibold tracking-widest text-[#1f5e4b] uppercase">
            Neighborhood Tool Library
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">
            Borrow what you need.
            <br />
            Lend what you don’t.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-stone-600">
            LendLoop connects neighbors to share drills, pressure washers,
            camping gear, and kitchen equipment — with automatic borrow updates
            and friendly return reminders.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            {isSignedIn ? (
              <Link href="/board">
                <Button>
                  Go to Neighborhood Board
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            ) : (
              <SignInButton mode="redirect" forceRedirectUrl="/board">
                <Button>
                  Sign in to lend or borrow
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </SignInButton>
            )}
          </div>
        </section>

        {/* Read-only public list */}
        <section className="mt-14">
          <div className="flex flex-col justify-between gap-2 border-b border-[#e7e5e0] pb-4 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-stone-900">
                Available in the neighborhood
              </h2>
              <p className="mt-0.5 text-sm text-stone-500">
                Live read-only preview — showing tool name and category only.
              </p>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs text-stone-500">
              <Lock className="h-3.5 w-3.5 text-[#1f5e4b]" />
              <span>Owner details are private to signed-in neighbors</span>
            </div>
          </div>

          {publicTools === undefined ? (
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-24 animate-pulse rounded-xl border border-[#e7e5e0] bg-white p-4"
                />
              ))}
            </div>
          ) : publicTools.length === 0 ? (
            <Card className="mt-6 flex flex-col items-center justify-center px-6 py-12 text-center">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-stone-100 text-stone-500">
                <Wrench className="h-5 w-5" />
              </div>
              <p className="mt-3 text-sm font-medium text-stone-900">
                No tools available right now
              </p>
              <p className="mt-1 text-sm text-stone-500">
                Sign in to list the first tool for your neighbors to borrow.
              </p>
            </Card>
          ) : (
            <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {publicTools.map((tool) => (
                <Card
                  key={tool._id}
                  className="flex flex-col justify-between p-4 transition-colors hover:border-stone-300"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-sm font-semibold text-stone-900">
                      {tool.name}
                    </h3>
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <Badge tone="brand">{CATEGORY_LABELS[tool.category]}</Badge>
                    <span className="text-xs text-stone-400">Available</span>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export function PublicBoard({ configured }: { configured: boolean }) {
  if (!configured) {
    return (
      <div className="min-h-screen bg-[#fafaf8]">
        <header className="border-b border-[#e7e5e0] bg-white">
          <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
            <BrandMark />
            <Badge tone="amber">Setup Required</Badge>
          </div>
        </header>
        <main className="mx-auto max-w-2xl px-6 py-20">
          <h1 className="text-3xl font-semibold tracking-tight text-stone-900">
            Borrow what you need. Lend what you don’t.
          </h1>
          <Card className="mt-6 p-6">
            <h2 className="text-sm font-semibold text-stone-900">
              Connect Clerk & Convex to activate LendLoop
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-stone-600">
              Copy <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">.env.example</code> to{" "}
              <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">.env.local</code>, add your
              Clerk keys, and run{" "}
              <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">npx convex dev</code>. See{" "}
              <code className="rounded bg-stone-100 px-1.5 py-0.5 text-xs">README.md</code> for step-by-step
              instructions.
            </p>
          </Card>
        </main>
      </div>
    );
  }

  return <LivePublicCatalog />;
}
