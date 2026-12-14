import { isAppConfigured } from "@/lib/env";
import { PublicBoard } from "@/components/public-board";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <PublicBoard configured={isAppConfigured()} />;
}
