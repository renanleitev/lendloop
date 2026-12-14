export function isAppConfigured(): boolean {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;

  return Boolean(
    convexUrl &&
      convexUrl.startsWith("http") &&
      !convexUrl.includes("your-deployment") &&
      clerkKey &&
      !clerkKey.includes("replace_me")
  );
}
