"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { useMemo } from "react";
import { isClerkConfigured, isConvexConfigured } from "@/lib/env";

function ConvexWithClerkWrapper({ children }: { children: React.ReactNode }) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL ?? "";
  const client = useMemo(
    () => (isConvexConfigured() ? new ConvexReactClient(convexUrl) : null),
    [convexUrl]
  );

  if (!client) {
    return <>{children}</>;
  }

  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      {children}
    </ConvexProviderWithClerk>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  if (!isClerkConfigured()) {
    return <>{children}</>;
  }

  return (
    <ClerkProvider>
      <ConvexWithClerkWrapper>{children}</ConvexWithClerkWrapper>
    </ClerkProvider>
  );
}
