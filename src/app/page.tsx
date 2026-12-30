import Link from "next/link";
import { Wrench, ShieldCheck, ArrowRight } from "lucide-react";
import { PublicToolList } from "@/components/PublicToolList";
import { isClerkConfigured, isConvexConfigured } from "@/lib/env";

export default function HomePage() {
  const clerkReady = isClerkConfigured();
  const convexReady = isConvexConfigured();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Wrench className="h-5 w-5" />
            </div>
            <span className="text-lg font-bold tracking-tight text-slate-900">
              LendLoop
            </span>
          </div>

          <Link
            href="/sign-in"
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            Sign in to lend or borrow
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
        <section className="max-w-2xl">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            LendLoop
          </h1>
          <p className="mt-3 text-lg text-slate-600">
            Borrow what you need. Lend what you don&apos;t.
          </p>
          <p className="mt-4 text-sm leading-relaxed text-slate-500">
            A neighborhood tool-lending board. Browse available tools below, then
            sign in to list your own tools, request a borrow window, and track
            automated reminders.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/sign-in"
              className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-slate-800"
            >
              Sign in to lend or borrow
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              Open Dashboard
            </Link>
          </div>
        </section>

        {(!clerkReady || !convexReady) && (
          <div className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold">Local setup notice</p>
            <p className="mt-1 text-amber-800">
              Configure{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
                NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
              </code>
              ,{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
                CLERK_SECRET_KEY
              </code>
              , and{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
                NEXT_PUBLIC_CONVEX_URL
              </code>{" "}
              in{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
                .env.local
              </code>{" "}
              (see{" "}
              <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
                .env.example
              </code>
              ) to connect live authentication and real-time Convex data.
            </p>
          </div>
        )}

        <section className="mt-12">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Available Tools Nearby
              </h2>
              <p className="text-xs text-slate-500">
                Read-only preview showing tool name and category only. Sign in
                to view condition, lender details, and request dates.
              </p>
            </div>
            <div className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Privacy-minimized public view
            </div>
          </div>

          {clerkReady && convexReady ? (
            <PublicToolList />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {[
                { name: "Cordless Hammer Drill", category: "Power Tools" },
                { name: "Electric Hedge Trimmer", category: "Garden" },
                { name: "4-Person Dome Tent", category: "Camping" },
              ].map((sample) => (
                <div
                  key={sample.name}
                  className="flex items-center justify-between rounded-xl border border-dashed border-slate-300 bg-white px-4 py-3.5"
                >
                  <span className="font-medium text-slate-800">
                    {sample.name}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {sample.category}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
