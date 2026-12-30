import Link from "next/link";
import { DashboardClient } from "@/components/DashboardClient";
import { isClerkConfigured, isConvexConfigured } from "@/lib/env";

export default function DashboardPage() {
  if (!isClerkConfigured() || !isConvexConfigured()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <h1 className="text-lg font-semibold text-slate-900">
            Dashboard Requires Clerk &amp; Convex Configuration
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Copy <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">.env.example</code>{" "}
            to <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">.env.local</code>{" "}
            and add your Clerk and Convex keys to use the authenticated dashboard.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            Back to LendLoop
          </Link>
        </div>
      </div>
    );
  }

  return <DashboardClient />;
}
