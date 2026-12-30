export interface SecurityHeader {
  key: string;
  value: string;
}

export interface SecurityHeaderOptions {
  isDev?: boolean;
}

/**
 * Builds a hardened Content-Security-Policy compatible with Next.js 15,
 * @clerk/nextjs 7.x (Core 3 + Turnstile), Convex Cloud, and Google Fonts.
 * Never includes 'unsafe-eval' or bare '*' wildcards in production.
 */
export function buildContentSecurityPolicy(
  options: SecurityHeaderOptions = {}
): string {
  const isDev = options.isDev ?? process.env.NODE_ENV !== "production";

  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    ...(isDev ? ["'unsafe-eval'"] : []),
    "https://*.clerk.accounts.dev",
    "https://*.clerk.com",
    "https://clerk.com",
    "https://challenges.cloudflare.com",
  ];

  const connectSrc = [
    "'self'",
    "https://*.clerk.accounts.dev",
    "https://*.clerk.com",
    "https://clerk.com",
    "https://*.convex.cloud",
    "wss://*.convex.cloud",
    "https://*.convex.site",
    ...(isDev
      ? [
          "http://127.0.0.1:*",
          "ws://127.0.0.1:*",
          "http://localhost:*",
          "ws://localhost:*",
        ]
      : []),
  ];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://img.clerk.com https://*.clerk.com https://*.clerk.accounts.dev",
    `connect-src ${connectSrc.join(" ")}`,
    "frame-src 'self' https://challenges.cloudflare.com https://*.clerk.accounts.dev https://*.clerk.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ];

  return directives.join("; ");
}

/**
 * Returns the full set of HTTP security headers applied to all routes.
 * HSTS is enabled only in production so local HTTP development is unaffected.
 */
export function getSecurityHeaders(
  options: SecurityHeaderOptions = {}
): SecurityHeader[] {
  const isDev = options.isDev ?? process.env.NODE_ENV !== "production";

  const headers: SecurityHeader[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    },
    { key: "X-DNS-Prefetch-Control", value: "off" },
    {
      key: "Content-Security-Policy",
      value: buildContentSecurityPolicy({ isDev }),
    },
  ];

  if (!isDev) {
    headers.push({
      key: "Strict-Transport-Security",
      value: "max-age=63072000; includeSubDomains",
    });
  }

  return headers;
}
