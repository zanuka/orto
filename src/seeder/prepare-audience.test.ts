import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OrtoError } from "../utils/errors.js";
import { prepareSeed } from "./prepare.js";

const ADR = `# ADR 0002

## Decision

We keep the Hindsight bank on the machine. This architecture decision is a project invariant and a standard for later integrations.
`;

describe("prepareSeed audience guard", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  async function tempProject(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "orto-prepare-audience-"));
    dirs.push(dir);
    await mkdir(join(dir, ".orto"), { recursive: true });
    await mkdir(join(dir, "docs", "adr"), { recursive: true });
    await mkdir(join(dir, "docs", "external"), { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "fixture", private: true }),
      "utf8",
    );
    await writeFile(join(dir, "docs", "adr", "0002-clean.md"), ADR, "utf8");
    return dir;
  }

  it("holds unknown external page permissions in review and never auto-retains them", async () => {
    const root = await tempProject();
    await writeFile(
      join(root, "docs", "external", "page.md"),
      [
        "---",
        'source_url: "https://www.notion.so/page"',
        'source_revision: "rev-1"',
        'imported_at: "2026-12-09T00:00:00.000Z"',
        'source_audience: "unknown"',
        "---",
        "",
        "# Architecture",
        "",
        "We keep durable decisions in the bank as a project invariant and coding standard.",
        "",
      ].join("\n"),
      "utf8",
    );

    const prepared = await prepareSeed({
      projectRoot: root,
      bankId: "fixture",
      bankAudience: "lan",
      repoVisibility: "public",
    });

    expect(prepared.skippedAudienceReview).toBeGreaterThan(0);
    expect(prepared.audienceReviewPaths).toEqual(["docs/external/page.md"]);
    expect(
      prepared.factsToRetain.some((fact) =>
        fact.id.includes("docs/external/page.md"),
      ),
    ).toBe(false);
    expect(
      prepared.audienceComparisons.some(
        (row) =>
          row.sourceLabel === "docs/external/page.md" &&
          row.verdict === "unknown",
      ),
    ).toBe(true);
  });

  it("refuses retain from a private repo into a wider shared bank", async () => {
    const root = await tempProject();

    await expect(
      prepareSeed({
        projectRoot: root,
        bankId: "fixture",
        bankAudience: "public",
        repoVisibility: "private",
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(OrtoError);
      const orto = error as OrtoError;
      expect(orto.message).toMatch(/repository/);
      expect(orto.message).toMatch(/narrower than bank audience "public"/);
      expect(orto.hint).toMatch(/--allow-narrower-audience/);
      return true;
    });
  });

  it("dry-run comparisons include source and bank audience for restricted pages", async () => {
    const root = await tempProject();
    await writeFile(
      join(root, "docs", "external", "private.md"),
      [
        "---",
        'source_url: "https://www.notion.so/private"',
        'source_revision: "rev-1"',
        'imported_at: "2026-12-09T00:00:00.000Z"',
        'source_audience: "private"',
        "---",
        "",
        "# Architecture",
        "",
        "We keep durable decisions in the bank as a project invariant and coding standard.",
        "",
      ].join("\n"),
      "utf8",
    );

    const prepared = await prepareSeed({
      projectRoot: root,
      bankId: "fixture",
      bankAudience: "lan",
      repoVisibility: "public",
    });

    expect(prepared.skippedAudienceNarrower).toBeGreaterThan(0);
    expect(prepared.audienceNarrowerPaths).toEqual([
      "docs/external/private.md",
    ]);
    const comparison = prepared.audienceComparisons.find(
      (row) => row.sourceLabel === "docs/external/private.md",
    );
    expect(comparison?.sourceAudience).toBe("private");
    expect(comparison?.bankAudience).toBe("lan");
    expect(comparison?.verdict).toBe("narrower");
  });
});
