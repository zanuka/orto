import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { saveConfig, saveShareConfig } from "../config/load.js";
import { createShareConfig } from "../config/profiles.js";
import { createDefaultConfig } from "../config/schema.js";
import { OrtoError } from "../utils/errors.js";
import { printImportResult, runImport } from "./import.js";

const PAGE_ID = "abcd1234abcd1234abcd1234abcd1234";
const PAGE_URL = `https://www.notion.so/Private-${PAGE_ID}`;

async function setupProject(profile: "local" | "public" = "public"): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "orto-import-audience-"));
  await mkdir(join(root, ".orto"), { recursive: true });
  await mkdir(join(root, ".cursor"), { recursive: true });
  await writeFile(join(root, "package.json"), "{}\n", "utf8");
  await writeFile(
    join(root, ".cursor", "mcp.json"),
    JSON.stringify({
      mcpServers: {
        notion: { url: "https://mcp.notion.com/mcp" },
      },
    }),
    "utf8",
  );

  const config = createDefaultConfig({
    name: "fixture",
    root: ".",
    deploymentProfile: profile,
  });
  config.externalSources = {
    mcp: { notion: { serverName: "notion" } },
    allowlist: [],
  };
  await saveConfig(root, config, false);
  await saveShareConfig(
    root,
    createShareConfig({
      profile,
      ...(profile === "public"
        ? { baseUrl: "https://brain.example.com" }
        : {}),
    }),
    false,
  );
  return root;
}

function notionCaller(visibility: string) {
  return async () => ({
    markdown: "# Architecture\n\nDurable over ephemeral.\n",
    metadata: {
      id: PAGE_ID,
      url: PAGE_URL,
      last_edited_time: "2026-12-06T21:00:00.000Z",
      visibility,
      title: "Architecture",
    },
  });
}

describe("import audience guard", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(
      roots.map((root) => rm(root, { recursive: true, force: true })),
    );
    roots.length = 0;
  });

  it("refuses a private page into a public bank with an actionable message", async () => {
    const root = await setupProject("public");
    roots.push(root);

    await expect(
      runImport({
        cwd: root,
        urlOrId: PAGE_URL,
        add: true,
        to: "docs/external/private.md",
        callTool: notionCaller("private"),
      }),
    ).rejects.toSatisfy((error: unknown) => {
      expect(error).toBeInstanceOf(OrtoError);
      const orto = error as OrtoError;
      expect(orto.message).toMatch(/narrower than bank audience "public"/);
      expect(orto.hint).toMatch(/--allow-narrower-audience/);
      return true;
    });
  });

  it("dry-run shows the audience comparison for a restricted page", async () => {
    const root = await setupProject("public");
    roots.push(root);

    const result = await runImport({
      cwd: root,
      urlOrId: PAGE_URL,
      add: true,
      to: "docs/external/private.md",
      dryRun: true,
      callTool: notionCaller("private"),
    });

    expect(result.audience.verdict).toBe("narrower");
    expect(result.audience.sourceAudience).toBe("private");
    expect(result.audience.bankAudience).toBe("public");

    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => {
      lines.push(args.map(String).join(" "));
    };
    try {
      printImportResult(result);
    } finally {
      console.log = original;
    }
    expect(lines.some((line) => line.includes("[dry-run] Audience guard:"))).toBe(
      true,
    );
    expect(lines.some((line) => line.includes("→ narrower"))).toBe(true);
  });

  it("keeps unknown permissions in review and never treats them as auto-retainable", async () => {
    const root = await setupProject("public");
    roots.push(root);

    const result = await runImport({
      cwd: root,
      urlOrId: PAGE_URL,
      add: true,
      to: "docs/external/unknown.md",
      callTool: notionCaller("mystery"),
    });

    expect(result.outcome).toBe("written");
    expect(result.audience.verdict).toBe("unknown");
    expect(result.audienceReview).toBe(true);
    expect(result.frontmatter.source_audience).toBe("unknown");

    const text = await readFile(
      join(root, "docs/external/unknown.md"),
      "utf8",
    );
    expect(text).toContain('source_audience: "unknown"');
  });

  it("allows an explicit narrower-audience override", async () => {
    const root = await setupProject("public");
    roots.push(root);

    const result = await runImport({
      cwd: root,
      urlOrId: PAGE_URL,
      add: true,
      to: "docs/external/private.md",
      allowNarrowerAudience: true,
      callTool: notionCaller("private"),
    });

    expect(result.outcome).toBe("written");
    expect(result.audience.verdict).toBe("narrower");
    expect(result.frontmatter.source_audience).toBe("private");
  });
});
