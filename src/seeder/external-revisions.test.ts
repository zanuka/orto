import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createEmptyExternalRevisions,
  loadExternalRevisions,
  saveExternalRevisions,
  upsertExternalRevision,
} from "./external-revisions.js";

describe("external-revisions", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
    roots.length = 0;
  });

  it("round-trips revision state under .orto/local", async () => {
    const root = await mkdtemp(join(tmpdir(), "orto-ext-rev-"));
    roots.push(root);

    const empty = createEmptyExternalRevisions();
    const next = upsertExternalRevision(empty, "ext:notion:abc", {
      revision: "2026-12-06T21:00:00.000Z",
      contentHash: "hash",
      fetchedAt: "2026-12-06T21:01:00.000Z",
      canonicalUrl: "https://www.notion.so/page-abc",
    });
    await saveExternalRevisions(root, next);

    const loaded = await loadExternalRevisions(root);
    expect(loaded?.external["ext:notion:abc"]?.revision).toBe(
      "2026-12-06T21:00:00.000Z",
    );

    const raw = await readFile(
      join(root, ".orto", "local", "external-revisions.json"),
      "utf8",
    );
    expect(JSON.parse(raw).version).toBe(1);
  });

  it("returns undefined when the file is missing", async () => {
    const root = await mkdtemp(join(tmpdir(), "orto-ext-rev-missing-"));
    roots.push(root);
    expect(await loadExternalRevisions(root)).toBeUndefined();
  });
});
