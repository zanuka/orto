import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Judge } from "../judge/types.js";
import type { HindsightClient } from "../providers/hindsight/client.js";
import { runSeed } from "./seed.js";

const ADR = `# ADR 0002

## Decision

We keep the Hindsight bank on the machine. This architecture decision is a project invariant and a standard for later integrations.
`;

describe("seed free-path content secret scan (#109)", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  async function tempProject(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "orto-seed-secrets-"));
    dirs.push(dir);
    await mkdir(join(dir, ".orto"), { recursive: true });
    await mkdir(join(dir, "docs", "adr"), { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "fixture", private: true }),
      "utf8",
    );
    await writeFile(
      join(dir, ".orto", "config.json"),
      JSON.stringify({
        version: 1,
        name: "fixture",
        provider: "hindsight",
        bankId: "fixture",
        root: ".",
        createdAt: "2026-11-01T00:00:00.000Z",
        hindsightBaseUrl: "http://localhost:8888",
      }),
      "utf8",
    );
    return dir;
  }

  it("skips PEM sk- and AWS fixtures with no judge and retains a clean ADR", async () => {
    const root = await tempProject();
    const secret = "sk-test-abcdefghijklmnopqrstuvwxyz";
    const pem =
      "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0123456789abcdef\n-----END RSA PRIVATE KEY-----";
    const aws = "AKIAIOSFODNN7EXAMPLE";
    await writeFile(
      join(root, "docs", "adr", "0001.md"),
      `# ADR 0001\n\n## Decision\n\nWe keep the Hindsight bank on the machine. This architecture decision is a project invariant and a standard for later integrations.\n\n${pem}\n\n${secret}\n\nkey ${aws}\n`,
      "utf8",
    );
    await writeFile(join(root, "docs", "adr", "0002-clean.md"), ADR, "utf8");

    const judge: Judge = {
      id: "heuristic",
      async evaluate() {
        throw new Error("judge must not run for free-path secret skips");
      },
    };
    const client = {
      retain: vi.fn(async () => ({ success: true })),
    } as unknown as HindsightClient & { retain: ReturnType<typeof vi.fn> };
    const errors: string[] = [];
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map((part) => String(part)).join(" "));
    });
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    const result = await runSeed({
      cwd: root,
      resolvedJudge: {
        judgeId: "heuristic",
        confidence: 0.8,
        strict: false,
        judge,
      },
      client,
      apiKey: "test-key",
    });

    const stderr = errors.join("\n");
    expect(stderr).toContain(
      "Warning: skipped docs/adr/0001.md: section contains a secret.",
    );
    expect(stderr).not.toContain(secret);
    expect(stderr).not.toContain("MIIEow");
    expect(stderr).not.toContain(aws);
    expect(result.prepared.skippedSecrets).toBeGreaterThan(0);
    expect(
      result.prepared.factsToRetain.some((fact) => fact.id.includes("0001.md")),
    ).toBe(false);
    expect(
      result.prepared.factsToRetain.some((fact) =>
        fact.id.includes("0002-clean.md"),
      ),
    ).toBe(true);

    const retainCalls = client.retain.mock.calls;
    const payload = JSON.stringify(retainCalls);
    expect(payload).not.toContain(secret);
    expect(payload).not.toContain("MIIEow");
    expect(payload).not.toContain(aws);
  });
});
