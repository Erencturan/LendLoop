import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import nextConfig from "../next.config";
import {
  buildContentSecurityPolicy,
  getSecurityHeaders,
} from "../src/lib/security-headers";
import { hasValidClerkServerConfig } from "../src/lib/env";
import schema from "../convex/schema";
import { api, internal } from "../convex/_generated/api";
import {
  HMAC_SIGNATURE_HEADER,
  HMAC_TIMESTAMP_HEADER,
  signPayload,
} from "../convex/lib/hmac";

const modules = import.meta.glob("../convex/**/*.*s");
const TEST_SECRET = "test-security-hardening-secret-not-for-prod-1234";

function parseCspDirectives(csp: string): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const part of csp.split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [directive, ...tokens] = trimmed.split(/\s+/);
    map.set(directive, tokens);
  }
  return map;
}

describe("HTTP Security Headers & CSP", () => {
  it("includes all required hardened headers in production and enables HSTS only outside dev", () => {
    const prodHeaders = new Map(
      getSecurityHeaders({ isDev: false }).map((h) => [h.key, h.value])
    );
    const devHeaders = new Map(
      getSecurityHeaders({ isDev: true }).map((h) => [h.key, h.value])
    );

    expect(prodHeaders.get("X-Content-Type-Options")).toBe("nosniff");
    expect(prodHeaders.get("X-Frame-Options")).toBe("DENY");
    expect(prodHeaders.get("Referrer-Policy")).toBe(
      "strict-origin-when-cross-origin"
    );
    expect(prodHeaders.get("Permissions-Policy")).toBe(
      "camera=(), microphone=(), geolocation=(), interest-cohort=()"
    );
    expect(prodHeaders.get("X-DNS-Prefetch-Control")).toBe("off");
    expect(prodHeaders.get("Strict-Transport-Security")).toBe(
      "max-age=63072000; includeSubDomains"
    );
    expect(prodHeaders.get("Content-Security-Policy")).toBeTruthy();

    expect(devHeaders.has("Strict-Transport-Security")).toBe(false);
    expect(devHeaders.get("X-Frame-Options")).toBe("DENY");
    expect(devHeaders.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("enforces strict production CSP compatible with Clerk 7.x, Convex, and Google Fonts without unsafe-eval or wildcards", () => {
    const prodCsp = buildContentSecurityPolicy({ isDev: false });
    const directives = parseCspDirectives(prodCsp);

    expect(directives.get("default-src")).toEqual(["'self'"]);
    expect(directives.get("object-src")).toEqual(["'none'"]);
    expect(directives.get("base-uri")).toEqual(["'self'"]);
    expect(directives.get("form-action")).toEqual(["'self'"]);
    expect(directives.get("frame-ancestors")).toEqual(["'none'"]);
    expect(directives.get("worker-src")).toEqual(["'self'", "blob:"]);
    expect(directives.has("upgrade-insecure-requests")).toBe(true);

    const scriptSrc = directives.get("script-src") ?? [];
    expect(scriptSrc).toContain("'self'");
    expect(scriptSrc).toContain("https://*.clerk.accounts.dev");
    expect(scriptSrc).toContain("https://*.clerk.com");
    expect(scriptSrc).toContain("https://clerk.com");
    expect(scriptSrc).toContain("https://challenges.cloudflare.com");
    expect(scriptSrc).not.toContain("'unsafe-eval'");
    expect(scriptSrc).not.toContain("*");

    const connectSrc = directives.get("connect-src") ?? [];
    expect(connectSrc).toContain("'self'");
    expect(connectSrc).toContain("https://*.clerk.accounts.dev");
    expect(connectSrc).toContain("https://*.clerk.com");
    expect(connectSrc).toContain("https://clerk.com");
    expect(connectSrc).toContain("https://*.convex.cloud");
    expect(connectSrc).toContain("wss://*.convex.cloud");
    expect(connectSrc).toContain("https://*.convex.site");
    expect(connectSrc).not.toContain("*");

    const styleSrc = directives.get("style-src") ?? [];
    expect(styleSrc).toContain("https://fonts.googleapis.com");

    const fontSrc = directives.get("font-src") ?? [];
    expect(fontSrc).toContain("https://fonts.gstatic.com");

    const imgSrc = directives.get("img-src") ?? [];
    expect(imgSrc).toContain("https://img.clerk.com");

    const devCsp = buildContentSecurityPolicy({ isDev: true });
    const devDirectives = parseCspDirectives(devCsp);
    expect(devDirectives.get("script-src")).toContain("'unsafe-eval'");
    expect(devDirectives.has("upgrade-insecure-requests")).toBe(false);
  });

  it("wires security headers onto /(.*) in next.config.ts and disables X-Powered-By", async () => {
    expect(nextConfig.poweredByHeader).toBe(false);
    expect(typeof nextConfig.headers).toBe("function");
    const routes = await nextConfig.headers!();
    const catchAll = routes.find((r) => r.source === "/(.*)");
    expect(catchAll).toBeDefined();
    const keys = new Set(catchAll!.headers.map((h) => h.key));
    expect(keys.has("Content-Security-Policy")).toBe(true);
    expect(keys.has("X-Content-Type-Options")).toBe(true);
    expect(keys.has("X-Frame-Options")).toBe(true);
    expect(keys.has("Referrer-Policy")).toBe(true);
    expect(keys.has("Permissions-Policy")).toBe(true);
    expect(keys.has("X-DNS-Prefetch-Control")).toBe(true);
  });
});

describe("Middleware Clerk Server Config Validation", () => {
  it("rejects missing, placeholder, or malformed Clerk keys", () => {
    expect(hasValidClerkServerConfig(undefined, undefined)).toBe(false);
    expect(
      hasValidClerkServerConfig("pk_test_replace_me", "sk_test_valid123")
    ).toBe(false);
    expect(
      hasValidClerkServerConfig("pk_test_valid123", "sk_test_replace_me")
    ).toBe(false);
    expect(
      hasValidClerkServerConfig("not_a_pk", "sk_test_valid123")
    ).toBe(false);
    expect(
      hasValidClerkServerConfig("pk_test_valid123", "not_a_sk")
    ).toBe(false);
    expect(
      hasValidClerkServerConfig("pk_test_valid123", "sk_test_valid123")
    ).toBe(true);
    expect(
      hasValidClerkServerConfig("pk_live_valid123", "sk_live_valid123")
    ).toBe(true);
  });
});

describe("Convex HTTP & Outbound Webhook Hardening", () => {
  const originalSecret = process.env.N8N_SHARED_SECRET;
  const originalWebhookUrl = process.env.N8N_REQUEST_WEBHOOK_URL;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));
    process.env.N8N_SHARED_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    if (originalSecret === undefined) {
      delete process.env.N8N_SHARED_SECRET;
    } else {
      process.env.N8N_SHARED_SECRET = originalSecret;
    }
    if (originalWebhookUrl === undefined) {
      delete process.env.N8N_REQUEST_WEBHOOK_URL;
    } else {
      process.env.N8N_REQUEST_WEBHOOK_URL = originalWebhookUrl;
    }
  });

  it("rejects non-object JSON payloads and non-string optional fields with 400 and sets nosniff headers", async () => {
    const t = convexTest(schema, modules);

    for (const rawBody of ["null", "[]", '"hello"', "42"]) {
      const sig = await signPayload(rawBody, TEST_SECRET);
      const res = await t.fetch("/api/n8n/reminder-status", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [HMAC_TIMESTAMP_HEADER]: sig.timestamp,
          [HMAC_SIGNATURE_HEADER]: sig.signature,
        },
        body: rawBody,
      });
      expect(res.status).toBe(400);
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      expect(res.headers.get("cache-control")).toBe("no-store");
    }

    const badChannelBody = JSON.stringify({
      loanId: "fake-loan-id",
      idempotencyKey: "key-bad-channel",
      status: "sent",
      channel: 12345,
    });
    const badChannelSig = await signPayload(badChannelBody, TEST_SECRET);
    const badChannelRes = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: badChannelSig.timestamp,
        [HMAC_SIGNATURE_HEADER]: badChannelSig.signature,
      },
      body: badChannelBody,
    });
    expect(badChannelRes.status).toBe(400);

    const badSummaryBody = JSON.stringify({
      loanId: "fake-loan-id",
      idempotencyKey: "key-bad-summary",
      status: "sent",
      summary: { nested: true },
    });
    const badSummarySig = await signPayload(badSummaryBody, TEST_SECRET);
    const badSummaryRes = await t.fetch("/api/n8n/reminder-status", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [HMAC_TIMESTAMP_HEADER]: badSummarySig.timestamp,
        [HMAC_SIGNATURE_HEADER]: badSummarySig.signature,
      },
      body: badSummaryBody,
    });
    expect(badSummaryRes.status).toBe(400);

    const overdueSig = await signPayload("", TEST_SECRET);
    const overdueRes = await t.fetch("/api/n8n/overdue-loans", {
      method: "GET",
      headers: {
        [HMAC_TIMESTAMP_HEADER]: overdueSig.timestamp,
        [HMAC_SIGNATURE_HEADER]: overdueSig.signature,
      },
    });
    expect(overdueRes.status).toBe(200);
    expect(overdueRes.headers.get("x-content-type-options")).toBe("nosniff");
    expect(overdueRes.headers.get("cache-control")).toBe("no-store");
  });

  it("rejects non-http(s) outbound n8n webhook URLs without calling fetch", async () => {
    const t = convexTest(schema, modules);
    const alice = t.withIdentity({
      subject: "owner_sec",
      name: "Alice",
      email: "alice@example.com",
    });
    const bob = t.withIdentity({
      subject: "borrower_sec",
      name: "Bob",
      email: "bob@example.com",
    });

    await alice.mutation(api.users.syncCurrentUser, {});
    await bob.mutation(api.users.syncCurrentUser, {});

    const toolId = await alice.mutation(api.tools.create, {
      name: "Cordless Drill",
      category: "power_tools",
      condition: "good",
      description: "18V brushless cordless drill",
    });

    const loanId = await bob.mutation(api.requests.create, {
      toolId,
      startDate: "2026-12-30",
      endDate: "2027-01-02",
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch");

    process.env.N8N_REQUEST_WEBHOOK_URL = "file:///etc/passwd";
    const fileRes = await t.action(internal.n8n.sendRequestNotification, {
      loanId,
      eventType: "request_created",
    });
    expect(fileRes.skipped).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();

    process.env.N8N_REQUEST_WEBHOOK_URL = "not-a-valid-url";
    const badRes = await t.action(internal.n8n.sendRequestNotification, {
      loanId,
      eventType: "request_created",
    });
    expect(badRes.skipped).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
