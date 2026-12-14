import Link from "next/link";
import { SignIn } from "@clerk/nextjs";
import { BrandMark } from "@/components/navbar";
import { isAppConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

export default function SignInPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#fafaf8] px-4 py-12">
      <Link href="/" className="mb-8">
        <BrandMark />
      </Link>
      {isAppConfigured() ? (
        <SignIn forceRedirectUrl="/board" />
      ) : (
        <p className="text-sm text-stone-600">
          Configure Clerk environment variables in <code>.env.local</code> first.
        </p>
      )}
    </div>
  );
}
