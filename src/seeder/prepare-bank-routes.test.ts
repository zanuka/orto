import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { prepareSeed } from "./prepare.js";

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

describe("prepareSeed bankRoutes map", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  async function tempProject(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "orto-bank-routes-"));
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
      join(dir, "docs", "tokens", "colors.md"),
      TOKEN_DOC,
      "utf8",
    );
    await writeFile(
      join(dir, "docs", "billing", "invoices.md"),
      BILLING_DOC,
      "utf8",
    );
    return dir;
  }

  it("routes a design-token section away from the billing bank with no judge", async () => {
    const root = await tempProject();
    const prepared = await prepareSeed({
      projectRoot: root,
      bankId: "billing-service",
      bankRoutes: [
        {
          bankId: "design-system",
          paths: ["docs/tokens/**"],
        },
      ],
    });

    expect(
      prepared.factsToRetain.some((fact) =>
        fact.id.includes("docs/tokens/colors.md"),
      ),
    ).toBe(false);
    expect(
      prepared.routedAwayFacts.some(
        (fact) =>
          fact.id.includes("docs/tokens/colors.md") &&
          fact.route?.bankId === "design-system",
      ),
    ).toBe(true);
    expect(
      prepared.factsToRetain.some((fact) =>
        fact.id.includes("docs/billing/invoices.md"),
      ),
    ).toBe(true);
    expect(prepared.skippedRoutedAway).toBeGreaterThan(0);
  });

  it("leaves behavior unchanged when no map is configured", async () => {
    const root = await tempProject();
    const prepared = await prepareSeed({
      projectRoot: root,
      bankId: "billing-service",
    });
    expect(prepared.routedAwayFacts).toEqual([]);
    expect(prepared.skippedRoutedAway).toBe(0);
    expect(
      prepared.factsToRetain.every((fact) => fact.route === undefined),
    ).toBe(true);
    expect(
      prepared.factsToRetain.some((fact) =>
        fact.id.includes("docs/tokens/colors.md"),
      ),
    ).toBe(true);
  });
});
