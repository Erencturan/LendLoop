import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { describe, expect, it } from "vitest";

interface ComposeSpec {
  services: Record<
    string,
    {
      image?: string;
      build?: unknown;
      ports?: string[];
      networks?: string[];
      volumes?: string[];
      environment?: string[];
      healthcheck?: Record<string, unknown>;
    }
  >;
  networks?: Record<string, unknown>;
  volumes?: Record<string, unknown>;
}

describe("docker-compose.yml & Docker hygiene validation", () => {
  it("parses cleanly with loopback ports, pinned n8n image, healthchecks, explicit network, and zero hardcoded secrets", () => {
    const raw = fs.readFileSync(
      path.resolve(__dirname, "../docker-compose.yml"),
      "utf8"
    );
    const parsed = yaml.load(raw) as ComposeSpec;

    expect(parsed.services.n8n).toBeTruthy();
    expect(parsed.services["mock-notifier"]).toBeTruthy();

    expect(parsed.services.n8n.image).toMatch(/n8nio\/n8n:\d+\.\d+\.\d+/);
    expect(parsed.services.n8n.image).not.toContain(":latest");

    // Loopback-only host port bindings
    expect(parsed.services["mock-notifier"].ports).toContain("127.0.0.1:4000:4000");
    expect(parsed.services.n8n.ports?.[0]).toMatch(/^127\.0\.0\.1:/);

    // Explicit network
    expect(parsed.networks?.lendloop).toBeTruthy();
    expect(parsed.services.n8n.networks).toContain("lendloop");
    expect(parsed.services["mock-notifier"].networks).toContain("lendloop");

    // Healthchecks with bumped n8n start_period
    expect(parsed.services.n8n.healthcheck?.start_period).toBe("30s");
    expect(parsed.services["mock-notifier"].healthcheck).toBeTruthy();

    // Persistent data volume and read-only workflow mount
    expect(parsed.volumes?.n8n_data).toBeDefined();
    expect(parsed.services.n8n.volumes).toContain("n8n_data:/home/node/.n8n");
    expect(parsed.services.n8n.volumes).toContain("./n8n/workflows:/workflows:ro");

    // Required env vars & no hardcoded secrets
    const envLines = parsed.services.n8n.environment ?? [];
    expect(envLines.some((e) => e.startsWith("N8N_SHARED_SECRET=${"))).toBe(true);
    expect(envLines.some((e) => e.startsWith("N8N_ENCRYPTION_KEY=${"))).toBe(true);
    expect(envLines.some((e) => e.startsWith("WEBHOOK_URL="))).toBe(true);
    expect(envLines.some((e) => e.startsWith("N8N_SECURE_COOKIE="))).toBe(true);

    // .dockerignore exists for mock-notifier
    expect(
      fs.existsSync(
        path.resolve(__dirname, "../services/mock-notifier/.dockerignore")
      )
    ).toBe(true);
  });
});
