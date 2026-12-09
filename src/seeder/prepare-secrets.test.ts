import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { prepareSeed } from "./prepare.js";

const ADR = `# ADR 0002

## Decision

We keep the Hindsight bank on the machine. This architecture decision is a project invariant and a standard for later integrations.
`;

describe("prepareSeed free-path content secret scan", () => {
  const dirs: string[] = [];

  afterEach(async () => {
    await Promise.all(
      dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    );
  });

  async function tempProject(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "orto-prepare-secrets-"));
    dirs.push(dir);
    await mkdir(join(dir, ".orto"), { recursive: true });
    await mkdir(join(dir, "docs", "adr"), { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({ name: "fixture", private: true }),
      "utf8",
    );
    return dir;
  }

  it("skips PEM sk- and AWS fixtures without a judge and keeps a clean ADR", async () => {
    const root = await tempProject();
    const secret = "sk-test-abcdefghijklmnopqrstuvwxyz";
    const pem =
      "-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA0123456789abcdef\n-----END RSA PRIVATE KEY-----";
    const aws = "AKIAIOSFODNN7EXAMPLE";
    await writeFile(
      join(root, "docs", "adr", "0001-secret.md"),
      `# ADR 0001\n\n## Decision\n\nWe keep the Hindsight bank on the machine. This architecture decision is a project invariant and a standard for later integrations.\n\n${pem}\n\n${secret}\n\n${aws}\n`,
      "utf8",
    );
    await writeFile(join(root, "docs", "adr", "0002-clean.md"), ADR, "utf8");

    const prepared = await prepareSeed({
      projectRoot: root,
      bankId: "fixture",
    });

    expect(prepared.skippedSecrets).toBeGreaterThan(0);
    expect(prepared.secretSkipPaths).toEqual(["docs/adr/0001-secret.md"]);
    expect(
      prepared.factsToRetain.some((fact) =>
        fact.id.includes("0001-secret.md"),
      ),
    ).toBe(false);
    expect(
      prepared.factsToRetain.some((fact) => fact.id.includes("0002-clean.md")),
    ).toBe(true);
    expect(
      JSON.stringify(prepared.factsToRetain).includes(secret) ||
        JSON.stringify(prepared.factsToRetain).includes("MIIEow") ||
        JSON.stringify(prepared.factsToRetain).includes(aws),
    ).toBe(false);
  });
});
