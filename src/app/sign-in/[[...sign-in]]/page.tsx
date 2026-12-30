import { SignIn } from "@clerk/nextjs";
import Link from "next/link";
import { isClerkConfigured } from "@/lib/env";

export default function SignInPage() {
  if (!isClerkConfigured()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
          <h1 className="text-lg font-semibold text-slate-900">
            Clerk Not Configured
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Add your Clerk keys to{" "}
            <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">
              .env.local
            </code>{" "}
            to enable authentication.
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

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <SignIn fallbackRedirectUrl="/dashboard" />
    </div>
  );
}
