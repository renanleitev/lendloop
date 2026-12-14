import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { isAppConfigured } from "@/lib/env";
import { WorkspaceShell } from "@/components/workspace-shell";

export const dynamic = "force-dynamic";

export default async function BoardPage() {
  if (!isAppConfigured()) {
    redirect("/");
  }

  const { userId } = await auth();
  if (!userId) {
    redirect("/sign-in");
  }

  return <WorkspaceShell />;
}
