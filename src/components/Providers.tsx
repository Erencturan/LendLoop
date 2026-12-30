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
    <ClerkProvider
      appearance={{
        variables: {
          colorPrimary: "#FF385C",
          colorForeground: "#222222",
          colorMutedForeground: "#6A6A6A",
          colorBackground: "#FFFFFF",
          borderRadius: "0.75rem",
          fontFamily: "var(--font-plus-jakarta), sans-serif",
        },
      }}
    >
      <ConvexWithClerkWrapper>{children}</ConvexWithClerkWrapper>
    </ClerkProvider>
  );
}
