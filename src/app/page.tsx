import Link from "next/link";
import { ArrowDown, ArrowRight, Lock } from "lucide-react";
import { Brand } from "@/components/Brand";
import { PublicToolCard, PublicToolList } from "@/components/PublicToolList";
import { isClerkConfigured, isConvexConfigured } from "@/lib/env";

export default function HomePage() {
  const clerkReady = isClerkConfigured();
  const convexReady = isConvexConfigured();

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="site-header">
        <div className="container-page flex h-[72px] items-center justify-between gap-4">
          <Brand />
          <nav aria-label="Main navigation" className="flex items-center gap-1 sm:gap-3">
            <a href="#available-tools" className="nav-link hidden md:inline-flex">
              Available tools
            </a>
            <a href="#how-it-works" className="nav-link hidden md:inline-flex">
              How it works
            </a>
            <Link href="/dashboard" className="nav-link hidden sm:inline-flex">
              Dashboard
            </Link>
            <Link href="/sign-in" className="btn-primary px-3 py-2.5 text-xs sm:px-4 sm:text-sm">
              <span className="hidden sm:inline">Sign in to lend or borrow</span>
              <span className="sm:hidden">Sign in</span>
            </Link>
          </nav>
        </div>
      </header>

      <main className="container-page flex-1 pt-8 pb-16 sm:pt-10">
        <section className="grid items-stretch gap-8 rounded-3xl bg-surface px-6 py-8 sm:px-10 lg:grid-cols-[1.65fr_1fr] lg:gap-10 lg:py-8">
          <div className="flex flex-col justify-center">
            <h1 className="text-[40px] leading-[1.06] font-bold tracking-[-0.025em] text-ink sm:text-5xl lg:text-5xl">
              Borrow what you need.
              <span className="block">Lend what you don&apos;t.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[15px] leading-7 text-muted sm:text-base">
              The tools for your next project are already in your neighborhood.
              Borrow from people nearby, or share the things you only use now
              and then.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href="/sign-in" className="btn-primary">
                Sign in to lend or borrow
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <a href="#available-tools" className="btn-secondary px-5 py-3">
                Browse tools
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div id="how-it-works" className="flex flex-col justify-center border-t border-line-strong pt-6 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
            <h2 className="mb-5 text-lg font-semibold text-ink">How LendLoop works</h2>
            <ol className="space-y-5">
              {[
                {
                  title: "Find the right tool",
                  body: "See what your neighbors have available to share.",
                },
                {
                  title: "Choose your dates",
                  body: "Request dates and get the owner's approval.",
                },
                {
                  title: "Use it and pass it on",
                  body: "Return the tool, or list one of your own.",
                },
              ].map((step, index) => (
                <li key={step.title} className="flex items-start gap-4">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line-strong bg-white text-sm font-semibold text-ink">
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-ink">{step.title}</p>
                    <p className="mt-0.5 text-sm leading-5 text-muted">{step.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {(!clerkReady || !convexReady) && (
          <div className="mt-8 rounded-2xl bg-[#fef7ec] p-5 text-sm text-[#92400e]">
            <p className="font-semibold">Local setup notice</p>
            <p className="mt-1 text-[#92400e]">
              Configure{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs">
                NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
              </code>
              ,{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs">
                CLERK_SECRET_KEY
              </code>
              , and{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs">
                NEXT_PUBLIC_CONVEX_URL
              </code>{" "}
              in{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs">
                .env.local
              </code>{" "}
              (see{" "}
              <code className="rounded bg-white px-1 py-0.5 text-xs">
                .env.example
              </code>
              ) to connect live authentication and real-time Convex data.
            </p>
          </div>
        )}

        <section id="available-tools" className="mt-8">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-semibold text-ink">Available tools nearby</h2>
              <p className="mt-1.5 text-sm text-muted">
                Sign in to see condition, lender details, and request dates.
              </p>
            </div>
            <p className="inline-flex items-center gap-1.5 text-xs text-muted">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Public preview shows tool names and categories only
            </p>
          </div>

          {clerkReady && convexReady ? (
            <PublicToolList />
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {(
                [
                  { name: "Cordless Hammer Drill", category: "power_tools" },
                  { name: "Electric Hedge Trimmer", category: "garden" },
                  { name: "4-Person Dome Tent", category: "camping" },
                ] as const
              ).map((sample) => (
                <PublicToolCard
                  key={sample.name}
                  name={sample.name}
                  category={sample.category}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="container-page flex flex-wrap items-center justify-between gap-4 py-7">
          <p className="text-sm text-muted">LendLoop — A neighborhood tool-lending board.</p>
          <div className="flex items-center gap-5 text-sm font-medium text-ink">
            <Link href="/dashboard" className="hover:underline underline-offset-4">Dashboard</Link>
            <Link href="/sign-up" className="hover:underline underline-offset-4">Create an account</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
