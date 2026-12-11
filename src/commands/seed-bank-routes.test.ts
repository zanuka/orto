import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Judge } from "../judge/types.js";
import type { HindsightClient } from "../providers/hindsight/client.js";
import { runSeed } from "./seed.js";

const TOKEN_DOC = `# Design tokens

## Architecture

Design tokens are a durable standard for color and typography across the design system.
This architecture decision keeps tokens outside the billing bank.
`;

const BILLING_DOC = `# Invoices

## Decision

Invoice retention and payment retries are durable billing decisions and standards.
This architecture invariant belongs in the billing-service bank.
`;

describe("seed bankRoutes map (#113)", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  async function tempProject(withRoutes: boolean): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "orto-seed-bank-routes-"));
    dirs.push(dir);
    await mkdir(join(dir, ".orto"), { recursive: true });
    await mkdir(join(dir, "docs", "tokens"), { recursive: true });
    await mkdir(join(dir, "docs", "billing"), { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "billing-fixture", private: true }),
      "utf8",
    );
    await writeFile(
      join(dir, ".orto", "config.json"),
      JSON.stringify({
        version: 1,
        name: "billing-fixture",
        provider: "hindsight",
        bankId: "billing-service",
        root: ".",
        createdAt: "2026-11-01T00:00:00.000Z",
        hindsightBaseUrl: "http://localhost:8888",
        ...(withRoutes
          ? {
              bankRoutes: [
                {
                  bankId: "design-system",
                  paths: ["docs/tokens/**"],
                },
              ],
            }
          : {}),
      }),
      "utf8",
    );
    await writeFile(join(dir, "docs", "tokens", "colors.md"), TOKEN_DOC, "utf8");
    await writeFile(
      join(dir, "docs", "billing", "invoices.md"),
      BILLING_DOC,
      "utf8",
    );
    return dir;
  }

  function heuristicJudge(): Judge {
    return {
      id: "heuristic",
      async evaluate() {
        throw new Error("judge must not run for free-path bank routing");
      },
    };
  }

  it("dry-run prints bank + rule and skips design tokens with Jev off", async () => {
    const root = await tempProject(true);
    const logs: string[] = [];
    const errors: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      logs.push(args.map((part) => String(part)).join(" "));
    });
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.map((part) => String(part)).join(" "));
    });
    const client = {
      retain: vi.fn(async () => ({ success: true })),
    } as unknown as HindsightClient & { retain: ReturnType<typeof vi.fn> };

    const result = await runSeed({
      cwd: root,
      dryRun: true,
      resolvedJudge: {
        judgeId: "heuristic",
        confidence: 0.8,
        strict: false,
        judge: heuristicJudge(),
      },
      client,
      apiKey: "test-key",
    });

    const stdout = logs.join("\n");
    expect(stdout).toContain("[dry-run] Bank routing:");
    expect(stdout).toMatch(/bank=design-system/);
    expect(stdout).toMatch(/rule=map:docs\/tokens\/\*\*/);
    expect(stdout).toContain("→ skip-current");
    expect(errors.join("\n")).toContain('routed to bank "design-system"');
    expect(
      result.prepared.factsToRetain.some((fact) =>
        fact.id.includes("docs/tokens/colors.md"),
      ),
    ).toBe(false);
    expect(result.prepared.skippedRoutedAway).toBeGreaterThan(0);
    expect(client.retain).not.toHaveBeenCalled();
  });

  it("no map configured: dry-run does not print bank routing", async () => {
    const root = await tempProject(false);
    const logs: string[] = [];
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      logs.push(args.map((part) => String(part)).join(" "));
    });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const client = {
      retain: vi.fn(async () => ({ success: true })),
    } as unknown as HindsightClient & { retain: ReturnType<typeof vi.fn> };

    const result = await runSeed({
      cwd: root,
      dryRun: true,
      resolvedJudge: {
        judgeId: "heuristic",
        confidence: 0.8,
        strict: false,
        judge: heuristicJudge(),
      },
      client,
      apiKey: "test-key",
    });

    expect(logs.join("\n")).not.toContain("Bank routing:");
    expect(result.prepared.skippedRoutedAway).toBe(0);
    expect(
      result.prepared.factsToRetain.some((fact) =>
        fact.id.includes("docs/tokens/colors.md"),
      ),
    ).toBe(true);
  });
});
