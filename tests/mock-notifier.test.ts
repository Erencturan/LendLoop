import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import type http from "node:http";
import { createMockNotifierServer } from "../services/mock-notifier/server.mjs";

describe("Local mock-notifier service", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = createMockNotifierServer();
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("responds to /health, records /notify & /alerts, returns 413 on oversized bodies, and lists via /notifications", async () => {
    const health = await fetch(`${baseUrl}/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({
      status: "ok",
      service: "lendloop-mock-notifier",
      mode: "local-dev-only",
    });

    const notifyRes = await fetch(`${baseUrl}/notify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        kind: "request_notification",
        to: "alice@example.com",
        subject: "New borrow request",
      }),
    });
    expect(notifyRes.status).toBe(200);

    const alertRes = await fetch(`${baseUrl}/alerts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        workflowName: "LendLoop — 02 Overdue Reminders",
        errorMessage: "Timeout",
      }),
    });
    expect(alertRes.status).toBe(200);

    // Oversized body (> 64 KB) cleanly returns HTTP 413 without tearing down socket
    const oversizedRes = await fetch(`${baseUrl}/notify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ data: "x".repeat(70 * 1024) }),
    });
    expect(oversizedRes.status).toBe(413);

    const listRes = await fetch(`${baseUrl}/notifications`);
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()) as {
      count: number;
      notifications: Array<{ kind: string }>;
    };
    expect(listed.count).toBe(2);

    const alertsOnly = await fetch(`${baseUrl}/notifications?kind=error_alert`);
    const alertsJson = (await alertsOnly.json()) as { count: number };
    expect(alertsJson.count).toBe(1);

    const badJson = await fetch(`${baseUrl}/notify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad-json",
    });
    expect(badJson.status).toBe(400);

    const delRes = await fetch(`${baseUrl}/notifications`, { method: "DELETE" });
    expect(delRes.status).toBe(200);
  });
});
