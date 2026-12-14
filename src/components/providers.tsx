"use client";

import { ClerkProvider, useAuth, useUser } from "@clerk/nextjs";
import {
  ConvexReactClient,
  useConvexAuth,
  useMutation,
} from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { api } from "@convex/_generated/api";

const CONVEX_URL = process.env.NEXT_PUBLIC_CONVEX_URL;
const CLERK_KEY = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

function UserSyncEffect() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const { userId } = useAuth();
  const { user } = useUser();
  const syncUser = useMutation(api.users.syncCurrentUser);
  const syncedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !userId || !user) {
      syncedKeyRef.current = null;
      return;
    }

    const fullName =
      user.fullName ||
      [user.firstName, user.lastName].filter(Boolean).join(" ") ||
      user.username ||
      "Neighbor";
    const primaryEmail = user.primaryEmailAddress?.emailAddress ?? "";
    const syncKey = `${userId}:${fullName}:${primaryEmail}`;

    if (syncedKeyRef.current === syncKey) return;
    syncedKeyRef.current = syncKey;

    syncUser({
      fallbackName: fullName,
      fallbackEmail: primaryEmail || undefined,
    }).catch(() => {
      syncedKeyRef.current = null;
    });
  }, [isLoading, isAuthenticated, userId, user, syncUser]);

  return null;
}

function ConvexClerkBridge({ children }: { children: ReactNode }) {
  const convex = useMemo(() => {
    const url = CONVEX_URL || "https://placeholder.convex.cloud";
    return new ConvexReactClient(url);
  }, []);

  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <UserSyncEffect />
      {children}
    </ConvexProviderWithClerk>
  );
}

export function AppProviders({ children }: { children: ReactNode }) {
  if (!CLERK_KEY || CLERK_KEY.includes("replace_me")) {
    return <>{children}</>;
  }

  return (
    <ClerkProvider
      afterSignOutUrl="/"
      appearance={{
        variables: {
          colorPrimary: "#1f5e4b",
          colorForeground: "#1c1917",
          colorBackground: "#ffffff",
          borderRadius: "0.75rem",
        },
      }}
    >
      <ConvexClerkBridge>{children}</ConvexClerkBridge>
    </ClerkProvider>
  );
}
