import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { toRetainItems, prepareSeed } from "./prepare.js";

const README = `# Architecture

We keep durable decisions in the bank as a project invariant and coding standard for later integrations.
`;

describe("prepareSeed repo-qualified document ids", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  async function tempProject(name: string): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), `orto-${name}-`));
    dirs.push(dir);
    await mkdir(join(dir, ".orto"), { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name, private: true }),
      "utf8",
    );
    await writeFile(join(dir, "README.md"), README, "utf8");
    return dir;
  }

  it("keeps default single-bank ids unchanged", async () => {
    const root = await tempProject("single");
    const prepared = await prepareSeed({
      projectRoot: root,
      bankId: "shared-bank",
    });
    const ids = prepared.factsToRetain.map((fact) => fact.id);
    expect(ids.some((id) => id.startsWith("orto:README.md#"))).toBe(true);
    expect(ids.some((id) => id.includes("orto:single:"))).toBe(false);
  });

  it("two fixture repos seeding one shared bank do not overwrite each other", async () => {
    const repoA = await tempProject("repo-a");
    const repoB = await tempProject("repo-b");

    const preparedA = await prepareSeed({
      projectRoot: repoA,
      bankId: "company-brain",
      repoKey: "repo-a",
    });
    const preparedB = await prepareSeed({
      projectRoot: repoB,
      bankId: "company-brain",
      repoKey: "repo-b",
    });

    const idsA = new Set(toRetainItems(preparedA.factsToRetain).map((i) => i.document_id));
    const idsB = new Set(toRetainItems(preparedB.factsToRetain).map((i) => i.document_id));

    expect([...idsA].some((id) => id.startsWith("orto:repo-a:README.md#"))).toBe(
      true,
    );
    expect([...idsB].some((id) => id.startsWith("orto:repo-b:README.md#"))).toBe(
      true,
    );

    for (const id of idsA) {
      expect(idsB.has(id)).toBe(false);
    }
    for (const id of idsB) {
      expect(idsA.has(id)).toBe(false);
    }
  });
});
