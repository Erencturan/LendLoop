export function isClerkConfigured(): boolean {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return Boolean(key && key.startsWith("pk_") && !key.includes("replace_me"));
}

export function hasValidClerkServerConfig(
  publishableKey: string | undefined = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY,
  secretKey: string | undefined = process.env.CLERK_SECRET_KEY
): boolean {
  return Boolean(
    publishableKey &&
      publishableKey.startsWith("pk_") &&
      !publishableKey.includes("replace_me") &&
      secretKey &&
      secretKey.startsWith("sk_") &&
      !secretKey.includes("replace_me")
  );
}

export function isConvexConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  return Boolean(
    url &&
      (url.startsWith("https://") || url.startsWith("http://")) &&
      !url.includes("your-deployment")
  );
}
