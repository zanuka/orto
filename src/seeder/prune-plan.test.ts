import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildPrunePlan, parseDocumentId } from "./prune-plan.js";

describe("parseDocumentId", () => {
  it("parses section, path, and other ids", () => {
    expect(parseDocumentId("orto:docs/a.md#goal")).toEqual({
      kind: "section",
      documentId: "orto:docs/a.md#goal",
      sourcePath: "docs/a.md",
      sectionSlug: "goal",
    });
    expect(parseDocumentId("orto:docs/a.md")).toEqual({
      kind: "path",
      documentId: "orto:docs/a.md",
      sourcePath: "docs/a.md",
    });
    expect(parseDocumentId("docs/a.md")).toEqual({
      kind: "path",
      documentId: "docs/a.md",
      sourcePath: "docs/a.md",
    });
    expect(parseDocumentId("session_1")).toEqual({
      kind: "other",
      documentId: "session_1",
    });
  });

  it("parses repo-qualified ids without treating the repo key as a path", () => {
    expect(parseDocumentId("orto:repo-a:README.md#architecture")).toEqual({
      kind: "section",
      documentId: "orto:repo-a:README.md#architecture",
      sourcePath: "README.md",
      sectionSlug: "architecture",
      repoKey: "repo-a",
    });
    expect(parseDocumentId("orto:repo-b:docs/a.md")).toEqual({
      kind: "path",
      documentId: "orto:repo-b:docs/a.md",
      sourcePath: "docs/a.md",
      repoKey: "repo-b",
    });
  });
});

describe("buildPrunePlan", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  async function tempProject(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "orto-prune-"));
    dirs.push(dir);
    await mkdir(join(dir, "docs"), { recursive: true });
    return dir;
  }

  it("groups path-gone and section-gone without false-positive orto ids", async () => {
    const root = await tempProject();
    await writeFile(
      join(root, "docs", "live.md"),
      "# Goal\n\nThis section stays durable and meaningful enough for extraction.\n\n# Other\n\nAnother durable section about architecture boundaries.\n",
      "utf8",
    );

    const plan = await buildPrunePlan({
      projectRoot: root,
      documentIds: [
        "orto:docs/missing.md#gone",
        "docs/missing-legacy.md",
        "docs/live.md",
        "orto:docs/live.md#goal",
        "orto:docs/live.md#removed-heading",
      ],
    });

    expect(plan.pathGone.map((c) => c.documentId).sort()).toEqual([
      "docs/missing-legacy.md",
      "orto:docs/missing.md#gone",
    ]);
    expect(plan.sectionGone.map((c) => c.documentId)).toEqual([
      "orto:docs/live.md#removed-heading",
    ]);
    expect(
      plan.all.some((c) => c.documentId === "orto:docs/live.md#goal"),
    ).toBe(false);
    expect(plan.all.some((c) => c.documentId === "docs/live.md")).toBe(false);
  });

  it("does not false path-gone orto:path ids when the file still exists", async () => {
    const root = await tempProject();
    await writeFile(
      join(root, "docs", "live.md"),
      "# Goal\n\nThis section stays durable and meaningful enough for extraction.\n",
      "utf8",
    );

    const plan = await buildPrunePlan({
      projectRoot: root,
      documentIds: [
        "orto:docs/live.md",
        "orto:docs/missing-whole.md",
      ],
    });

    expect(plan.pathGone.map((c) => c.documentId)).toEqual([
      "orto:docs/missing-whole.md",
    ]);
    expect(plan.pathGone[0]?.sourcePath).toBe("docs/missing-whole.md");
    expect(plan.all.some((c) => c.documentId === "orto:docs/live.md")).toBe(
      false,
    );
  });

  it("places --source and --document-id into explicit", async () => {
    const root = await tempProject();
    await writeFile(
      join(root, "docs", "live.md"),
      "# Goal\n\nThis section stays durable and meaningful enough for extraction.\n",
      "utf8",
    );

    const plan = await buildPrunePlan({
      projectRoot: root,
      documentIds: [
        "orto:docs/live.md#goal",
        "docs/live.md",
        "orto:docs/other.md#x",
      ],
      source: "docs/live.md",
      documentId: "session_custom",
    });

    expect(plan.explicit.map((c) => c.documentId).sort()).toEqual([
      "docs/live.md",
      "orto:docs/live.md#goal",
      "session_custom",
    ]);
    expect(plan.pathGone.map((c) => c.documentId)).toEqual([
      "orto:docs/other.md#x",
    ]);
  });

  it("prune in repo A never selects repo B's documents", async () => {
    const root = await tempProject();
    await writeFile(
      join(root, "docs", "live.md"),
      "# Goal\n\nThis section stays durable and meaningful enough for extraction.\n",
      "utf8",
    );

    const plan = await buildPrunePlan({
      projectRoot: root,
      repoKey: "repo-a",
      documentIds: [
        "orto:repo-a:docs/missing.md#gone",
        "orto:repo-b:docs/missing.md#gone",
        "orto:repo-a:docs/live.md#removed-heading",
        "orto:repo-b:docs/live.md#removed-heading",
        "orto:repo-a:docs/live.md#goal",
        "orto:docs/legacy.md#unqualified",
      ],
    });

    expect(plan.pathGone.map((c) => c.documentId)).toEqual([
      "orto:repo-a:docs/missing.md#gone",
    ]);
    expect(plan.sectionGone.map((c) => c.documentId)).toEqual([
      "orto:repo-a:docs/live.md#removed-heading",
    ]);
    expect(
      plan.all.some((c) => c.documentId.startsWith("orto:repo-b:")),
    ).toBe(false);
    expect(
      plan.all.some((c) => c.documentId === "orto:docs/legacy.md#unqualified"),
    ).toBe(false);
    expect(
      plan.all.some((c) => c.documentId === "orto:repo-a:docs/live.md#goal"),
    ).toBe(false);
  });
});
