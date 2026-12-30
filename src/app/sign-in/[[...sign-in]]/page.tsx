import { SignIn } from "@clerk/nextjs";
import { Brand, SetupScreen } from "@/components/Brand";
import { isClerkConfigured } from "@/lib/env";

export default function SignInPage() {
  if (!isClerkConfigured()) {
    return (
      <SetupScreen title="Clerk Not Configured">
        Add your Clerk keys to <code>.env.local</code> to enable authentication.
      </SetupScreen>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="site-header">
        <div className="container-page flex h-[72px] items-center">
          <Brand />
        </div>
      </header>
      <main className="flex flex-1 items-center justify-center bg-surface px-4 py-12">
        <SignIn fallbackRedirectUrl="/dashboard" />
      </main>
    </div>
  );
}
