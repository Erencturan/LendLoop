import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { signPayload, verifyHmacSignature } from "../convex/lib/hmac";

const require = createRequire(import.meta.url);
const WORKFLOWS_DIR = path.resolve(__dirname, "../n8n/workflows");
const TEST_SECRET = "test-n8n-interop-secret-not-for-prod-987654";

interface N8nNode {
  id: string;
  name: string;
  type: string;
  retryOnFail?: boolean;
  maxTries?: number;
  onError?: string;
  parameters: Record<string, unknown>;
}

interface N8nWorkflow {
  id?: string;
  name: string;
  settings: { errorWorkflow?: string; executionOrder?: string };
  nodes: N8nNode[];
  connections: Record<string, unknown>;
}

function loadWorkflow(filename: string): { raw: string; parsed: N8nWorkflow } {
  const fullPath = path.join(WORKFLOWS_DIR, filename);
  const raw = fs.readFileSync(fullPath, "utf8");
  return { raw, parsed: JSON.parse(raw) as N8nWorkflow };
}

interface RunCodeOptions {
  namedNodes?: Record<string, Array<{ json: Record<string, unknown> }>>;
  binaryBuffers?: Record<string, Buffer>;
  staticData?: Record<string, unknown>;
}

async function runCodeNode(
  jsCode: string,
  inputItems: Array<{
    json: Record<string, unknown>;
    binary?: Record<string, unknown>;
    pairedItem?: { item: number };
  }>,
  opts: RunCodeOptions = {}
) {
  const staticStore = opts.staticData ?? {};
  const $input = {
    first: () => inputItems[0],
    all: () => inputItems,
  };
  const $ = (nodeName: string) => ({
    all: () => opts.namedNodes?.[nodeName] ?? [],
    first: () => (opts.namedNodes?.[nodeName] ?? [])[0],
  });
  const ctx = {
    helpers: {
      getBinaryDataBuffer: async (_idx: number, key: string) => {
        const buf = opts.binaryBuffers?.[key];
        if (!buf) throw new Error(`Missing binary key ${key}`);
        return buf;
      },
    },
    getWorkflowStaticData: () => staticStore,
  };
  const asyncFn = new Function(
    "require",
    "$input",
    "$",
    "process",
    `return (async () => { ${jsCode} })();`
  );
  return (await asyncFn.call(ctx, require, $input, $, {
    ...process,
    env: { ...process.env, N8N_SHARED_SECRET: TEST_SECRET },
  })) as Array<{ json: Record<string, unknown> }>;
}

describe("n8n workflow JSON validation & live Code node cryptographic interop", () => {
  const files = [
    "01-request-notification.json",
    "02-overdue-reminders.json",
    "03-error-workflow.json",
  ];

  it("all 3 workflow JSON files parse cleanly, contain zero hardcoded secrets, wire errorWorkflow ID, and configure retries", () => {
    for (const file of files) {
      const { raw, parsed } = loadWorkflow(file);
      expect(parsed.name).toBeTruthy();
      expect(Array.isArray(parsed.nodes)).toBe(true);
      expect(parsed.nodes.length).toBeGreaterThanOrEqual(3);
      expect(parsed.connections).toBeTruthy();

      expect(raw).not.toMatch(/sk_(live|test)_/);
      expect(raw).not.toMatch(/pk_(live|test)_/);
      expect(raw).not.toMatch(/Bearer\s+[A-Za-z0-9._-]{20,}/);
      expect(raw).not.toMatch(/[0-9a-f]{40,}/i);

      const httpNodes = parsed.nodes.filter(
        (n) => n.type === "n8n-nodes-base.httpRequest"
      );
      expect(httpNodes.length).toBeGreaterThanOrEqual(1);
      for (const node of httpNodes) {
        expect(node.retryOnFail).toBe(true);
        expect(node.maxTries).toBeGreaterThanOrEqual(3);
      }
    }

    const wf1 = loadWorkflow("01-request-notification.json").parsed;
    const wf2 = loadWorkflow("02-overdue-reminders.json").parsed;
    const wf3 = loadWorkflow("03-error-workflow.json").parsed;

    expect(wf3.id).toBe("lendloop-error-workflow");
    expect(wf1.settings.errorWorkflow).toBe("lendloop-error-workflow");
    expect(wf2.settings.errorWorkflow).toBe("lendloop-error-workflow");

    // Workflow 2 normalizes CONVEX_SITE_URL trailing slashes and isolates per-item reminder errors
    const fetchNode = wf2.nodes.find((n) => n.id === "fetch-overdue")!;
    const sendNode = wf2.nodes.find((n) => n.id === "send-reminder")!;
    expect(String(fetchNode.parameters.url)).toContain("replace");
    expect(sendNode.onError).toBe("continueRegularOutput");
  });

  it("Workflow 1 reads binary rawBody, fails closed when rawBody missing, verifies HMAC, and deduplicates eventId", async () => {
    const { parsed } = loadWorkflow("01-request-notification.json");
    const verifyNode = parsed.nodes.find((n) => n.id === "verify-hmac")!;
    const jsCode = String(verifyNode.parameters.jsCode);

    const payload = {
      eventId: "request_created:loan_1:123",
      eventType: "request_created",
      loanId: "loan_1",
      status: "pending",
      toolName: "Cordless Drill",
      recipientName: "Alice",
      recipientEmail: "alice@example.com",
      startDate: "2027-01-01",
      endDate: "2027-01-03",
      occurredAt: "2026-12-30T10:00:00.000Z",
    };
    const rawBody = JSON.stringify(payload);
    const { timestamp, signature } = await signPayload(rawBody, TEST_SECRET);
    const staticData: Record<string, unknown> = {};

    // 1. Valid signature via item.binary.data (n8n webhook v2 rawBody: true)
    const validOut = await runCodeNode(
      jsCode,
      [
        {
          json: {
            headers: {
              "x-lendloop-timestamp": timestamp,
              "x-lendloop-signature": signature,
            },
            body: payload,
          },
          binary: { data: { mimeType: "application/json" } },
        },
      ],
      { binaryBuffers: { data: Buffer.from(rawBody, "utf8") }, staticData }
    );
    expect(validOut[0].json.valid).toBe(true);
    expect(validOut[0].json.deduplicated).toBe(false);

    // 2. Replay of same eventId within TTL is deduplicated (M4)
    const replayOut = await runCodeNode(
      jsCode,
      [
        {
          json: {
            headers: {
              "x-lendloop-timestamp": timestamp,
              "x-lendloop-signature": signature,
            },
            rawBody,
          },
        },
      ],
      { staticData }
    );
    expect(replayOut[0].json.valid).toBe(true);
    expect(replayOut[0].json.deduplicated).toBe(true);

    // 3. Fail-closed when rawBody and binary.data are both missing (L9)
    const missingRawOut = await runCodeNode(jsCode, [
      {
        json: {
          headers: {
            "x-lendloop-timestamp": timestamp,
            "x-lendloop-signature": signature,
          },
          body: payload,
        },
      },
    ]);
    expect(missingRawOut[0].json.valid).toBe(false);
    expect(String(missingRawOut[0].json.reason)).toContain("Missing raw request body");

    // 4. Stale timestamp rejected
    const oldTs = String(Math.floor(Date.now() / 1000) - 600);
    const oldSig =
      "sha256=" +
      crypto.createHmac("sha256", TEST_SECRET).update(`${oldTs}.${rawBody}`).digest("hex");
    const staleOut = await runCodeNode(jsCode, [
      {
        json: {
          headers: {
            "x-lendloop-timestamp": oldTs,
            "x-lendloop-signature": oldSig,
          },
          rawBody,
        },
      },
    ]);
    expect(staleOut[0].json.valid).toBe(false);
  });

  it("Workflow 2 signs GET & partial-failure POST write-backs that pass Convex HMAC verification", async () => {
    const { parsed } = loadWorkflow("02-overdue-reminders.json");
    const signGetNode = parsed.nodes.find((n) => n.id === "sign-get")!;
    const signWritebackNode = parsed.nodes.find((n) => n.id === "sign-writeback")!;

    const getOut = await runCodeNode(String(signGetNode.parameters.jsCode), [{ json: {} }]);
    const getVerified = await verifyHmacSignature({
      rawBody: "",
      timestampHeader: String(getOut[0].json.timestamp),
      signatureHeader: String(getOut[0].json.signature),
      secret: TEST_SECRET,
    });
    expect(getVerified.valid).toBe(true);

    // Partial batch: item 0 succeeded, item 1 failed
    const splitItems = [
      {
        json: {
          loanId: "loan_overdue_1",
          idempotencyKey: "overdue-reminder:loan_overdue_1:2026-12-30",
          toolName: "Tile Cutter",
          daysOverdue: 4,
        },
      },
      {
        json: {
          loanId: "loan_overdue_2",
          idempotencyKey: "overdue-reminder:loan_overdue_2:2026-12-30",
          toolName: "Ladder",
          daysOverdue: 2,
        },
      },
    ];
    const deliveryOutputs = [
      { json: { ok: true }, pairedItem: { item: 0 } },
      { json: { error: { message: "503 Service Unavailable" } }, pairedItem: { item: 1 } },
    ];

    const wbOut = await runCodeNode(
      String(signWritebackNode.parameters.jsCode),
      deliveryOutputs,
      { namedNodes: { "Split Overdue Loans": splitItems } }
    );
    expect(wbOut).toHaveLength(2);
    expect(wbOut[0].json.status).toBe("sent");
    expect(wbOut[1].json.status).toBe("failed");

    for (const item of wbOut) {
      const verified = await verifyHmacSignature({
        rawBody: String(item.json.rawBody),
        timestampHeader: String(item.json.timestamp),
        signatureHeader: String(item.json.signature),
        secret: TEST_SECRET,
      });
      expect(verified.valid).toBe(true);
    }
  });

  it("Workflow 3 Sanitize Error Metadata scrubs signatures, tokens, API keys, emails, and long secrets", async () => {
    const { parsed } = loadWorkflow("03-error-workflow.json");
    const sanitizeNode = parsed.nodes.find((n) => n.id === "sanitize-error")!;
    const out = await runCodeNode(String(sanitizeNode.parameters.jsCode), [
      {
        json: {
          workflow: { name: "LendLoop — 02 Overdue Reminders" },
          execution: {
            id: "exec_42",
            lastNodeExecuted: "Fetch Overdue Loans from Convex",
            error: {
              message:
                "Failed for bob@example.com with sha256=abcdef0123456789abcdef0123456789 Bearer tok123 sk_test_fakeKey999 and secret AbCdEfGhIjKlMnOpQrStUvWxYz0123456789",
            },
          },
        },
      },
    ]);
    const msg = String(out[0].json.errorMessage);
    expect(msg).not.toContain("bob@example.com");
    expect(msg).not.toContain("abcdef0123456789");
    expect(msg).not.toContain("tok123");
    expect(msg).not.toContain("sk_test_fakeKey999");
    expect(msg).not.toContain("AbCdEfGhIjKlMnOpQrStUvWxYz0123456789");
    expect(msg).toContain("[REDACTED_EMAIL]");
    expect(msg).toContain("sha256=[REDACTED]");
    expect(msg).toContain("Bearer [REDACTED]");
    expect(msg).toContain("[REDACTED_KEY]");
    expect(msg).toContain("[REDACTED_SECRET]");
  });
});
