/**
 * LOCAL-DEV ONLY mock notification & alert receiver for LendLoop.
 * Do NOT expose to the public internet or use in production.
 * In docker-compose.yml, this service is bound strictly to 127.0.0.1:4000.
 */
import http from "node:http";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

export const MAX_BODY_BYTES = 64 * 1024;
const MAX_STORED_ITEMS = 200;

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let total = 0;
    let tooLarge = false;
    const chunks = [];

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        return;
      }
      if (!tooLarge) {
        chunks.push(chunk);
      }
    });

    req.on("end", () => {
      if (tooLarge) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  });
  res.end(payload);
}

export function createMockNotifierServer() {
  const notifications = [];

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "GET" && url.pathname === "/health") {
      return sendJson(res, 200, {
        status: "ok",
        service: "lendloop-mock-notifier",
        mode: "local-dev-only",
        stored: notifications.length,
      });
    }

    if (req.method === "GET" && url.pathname === "/notifications") {
      const kindFilter = url.searchParams.get("kind");
      const filtered = kindFilter
        ? notifications.filter((n) => n.kind === kindFilter)
        : notifications;
      return sendJson(res, 200, {
        count: filtered.length,
        notifications: filtered,
      });
    }

    if (req.method === "DELETE" && url.pathname === "/notifications") {
      notifications.length = 0;
      return sendJson(res, 200, { ok: true, cleared: true });
    }

    if (
      req.method === "POST" &&
      (url.pathname === "/notify" || url.pathname === "/alerts")
    ) {
      try {
        const body = await readJsonBody(req);
        const record = {
          id: crypto.randomUUID(),
          kind: url.pathname === "/alerts" ? "error_alert" : body.kind || "notification",
          receivedAt: new Date().toISOString(),
          payload: body,
        };
        notifications.unshift(record);
        if (notifications.length > MAX_STORED_ITEMS) {
          notifications.pop();
        }
        console.log(JSON.stringify({ level: "info", event: "mock_notifier_received", ...record }));
        return sendJson(res, 200, {
          ok: true,
          id: record.id,
          receivedAt: record.receivedAt,
        });
      } catch (err) {
        if (err instanceof Error && err.message === "PAYLOAD_TOO_LARGE") {
          return sendJson(res, 413, { error: "Payload too large" });
        }
        return sendJson(res, 400, { error: "Invalid JSON body" });
      }
    }

    return sendJson(res, 404, { error: "Not found" });
  });

  return server;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const port = Number(process.env.PORT || 4000);
  const server = createMockNotifierServer();
  server.listen(port, "0.0.0.0", () => {
    console.log(
      JSON.stringify({
        level: "info",
        event: "mock_notifier_started",
        mode: "local-dev-only",
        port,
      })
    );
  });

  const shutdown = (signal) => {
    console.log(JSON.stringify({ level: "info", event: "mock_notifier_stopping", signal }));
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}
