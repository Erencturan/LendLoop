import { DashboardClient } from "@/components/DashboardClient";
import { SetupScreen } from "@/components/Brand";
import { isClerkConfigured, isConvexConfigured } from "@/lib/env";

export default function DashboardPage() {
  if (!isClerkConfigured() || !isConvexConfigured()) {
    return (
      <SetupScreen title="Dashboard Requires Clerk & Convex Configuration">
        Copy <code>.env.example</code> to <code>.env.local</code> and add your
        Clerk and Convex keys to use the authenticated dashboard.
      </SetupScreen>
    );
  }

  return <DashboardClient />;
}
