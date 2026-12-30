import fs from "node:fs";
import path from "node:path";
import yaml from "js-yaml";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

interface Step {
  run?: string;
  uses?: string;
  with?: Record<string, unknown>;
}
interface Job {
  "runs-on"?: string;
  steps?: Step[];
  env?: Record<string, string>;
}
interface Workflow {
  on?: Record<string, { branches?: string[] }>;
  permissions?: Record<string, string>;
  concurrency?: { group?: string; "cancel-in-progress"?: boolean };
  jobs?: Record<string, Job>;
}

describe("DevOps configuration validation", () => {
  it("CI workflow runs on main push/PR with least privilege, concurrency, Node 22 and all checks", () => {
    const wf = yaml.load(read(".github/workflows/ci.yml")) as Workflow;

    expect(wf.on?.push?.branches).toContain("main");
    expect(wf.on?.pull_request?.branches).toContain("main");
    expect(wf.permissions).toEqual({ contents: "read" });
    expect(wf.concurrency?.["cancel-in-progress"]).toBe(true);
    expect(wf.concurrency?.group).toBeTruthy();

    const checks = wf.jobs?.checks;
    expect(checks).toBeTruthy();
    const setup = checks!.steps?.find((s) => s.uses?.startsWith("actions/setup-node@"));
    expect(String(setup?.with?.["node-version"])).toBe("22");
    expect(setup?.with?.cache).toBe("npm");

    const runs = (checks!.steps ?? []).map((s) => s.run).filter(Boolean);
    for (const cmd of ["npm ci", "npm run typecheck", "npm run lint", "npm test", "npm run build"]) {
      expect(runs).toContain(cmd);
    }
    // Order matters: install before checks, build last
    expect(runs.indexOf("npm ci")).toBeLessThan(runs.indexOf("npm run typecheck"));
    expect(runs.indexOf("npm run build")).toBe(runs.length - 1);

    expect(wf.jobs?.docker).toBeTruthy();
    expect(wf.jobs!.docker.steps?.some((s) => s.run?.includes("docker compose config"))).toBe(true);
  });

  it("production Dockerfile is multi-stage, non-root, healthchecked, and does not copy a missing public/", () => {
    const df = read("Dockerfile");
    const stages = [...df.matchAll(/^FROM\s+(\S+)\s+AS\s+(\S+)/gim)].map((m) => m[2]);
    expect(stages).toEqual(expect.arrayContaining(["deps", "builder", "prod-deps", "runner"]));
    expect(df).toMatch(/^FROM node:22-alpine AS deps/m);
    expect(df).toMatch(/RUN npm ci\b/);
    expect(df).toMatch(/npm ci --omit=dev/);
    expect(df).toMatch(/ARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY/);
    expect(df).toMatch(/ARG NEXT_PUBLIC_CONVEX_URL/);
    expect(df).toMatch(/^USER nextjs$/m);
    expect(df).toMatch(/^HEALTHCHECK[\s\S]*?127\.0\.0\.1:3000/m);
    expect(df).toContain('CMD ["./node_modules/.bin/next", "start", "-H", "0.0.0.0", "-p", "3000"]');
    // next.config.ts needs typescript at runtime
    expect(df).toMatch(/node_modules\/typescript/);

    const copiesPublic = /^COPY\s+.*\bpublic\b/m.test(df.replace(/^#.*$/gm, ""));
    if (!fs.existsSync(path.join(ROOT, "public"))) {
      expect(copiesPublic).toBe(false);
    }
  });

  it("root .dockerignore keeps secrets and local artifacts out of the build context", () => {
    const lines = read(".dockerignore")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    for (const entry of [".git", "node_modules", ".next", ".env", ".env.*", "coverage"]) {
      expect(lines).toContain(entry);
    }
    expect(lines).not.toContain("package.json");
    expect(lines).not.toContain("src");
    expect(lines).not.toContain("next.config.ts");
  });

  it("docker-compose services use restart policies, no-new-privileges and capped json-file logs", () => {
    const compose = yaml.load(read("docker-compose.yml")) as {
      services: Record<
        string,
        {
          restart?: string;
          security_opt?: string[];
          logging?: { driver?: string; options?: Record<string, string> };
        }
      >;
    };
    for (const name of ["n8n", "mock-notifier"]) {
      const svc = compose.services[name];
      expect(svc.restart).toBe("unless-stopped");
      expect(svc.security_opt).toContain("no-new-privileges:true");
      expect(svc.logging?.driver).toBe("json-file");
      expect(svc.logging?.options?.["max-size"]).toBeTruthy();
      expect(svc.logging?.options?.["max-file"]).toBeTruthy();
    }
  });
});
