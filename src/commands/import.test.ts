import { mkdtemp, readFile, rm, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createDefaultConfig } from "../config/schema.js";
import { saveConfig } from "../config/load.js";
import { runImport } from "./import.js";

const PAGE_ID = "abcd1234abcd1234abcd1234abcd1234";
const PAGE_URL = `https://www.notion.so/Architecture-${PAGE_ID}`;

async function setupProject(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "orto-import-"));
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

  const config = createDefaultConfig({ name: "fixture", root: "." });
  config.externalSources = {
    mcp: { notion: { serverName: "notion" } },
    allowlist: [],
  };
  await saveConfig(root, config, false);
  return root;
}

function notionCaller(body: string, revision = "2026-12-06T21:00:00.000Z") {
  return async () => ({
    markdown: body,
    metadata: {
      id: PAGE_ID,
      url: PAGE_URL,
      last_edited_time: revision,
      visibility: "workspace",
      title: "Architecture",
    },
  });
}

describe("runImport", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(
      roots.map((root) => rm(root, { recursive: true, force: true })),
    );
    roots.length = 0;
  });

  it("dry-run with --add prints target and frontmatter and writes nothing", async () => {
    const root = await setupProject();
    roots.push(root);

    const result = await runImport({
      cwd: root,
      urlOrId: PAGE_URL,
      add: true,
      to: "docs/external/architecture.md",
      dryRun: true,
      callTool: notionCaller("# Architecture\n\nDurable over ephemeral.\n"),
      now: () => new Date("2026-12-07T12:00:00.000Z"),
    });

    expect(result.outcome).toBe("would-add");
    expect(result.snapshotPath).toBe("docs/external/architecture.md");
    expect(result.frontmatter.source_url).toBe(PAGE_URL);
    expect(result.frontmatter.source_revision).toBe(
      "2026-12-06T21:00:00.000Z",
    );
    expect(result.markdownPreview).toContain("source_url:");

    await expect(
      readFile(join(root, "docs/external/architecture.md"), "utf8"),
    ).rejects.toThrow();
  });

  it("writes snapshot with source frontmatter on live --add", async () => {
    const root = await setupProject();
    roots.push(root);

    const result = await runImport({
      cwd: root,
      urlOrId: PAGE_URL,
      add: true,
      to: "docs/external/architecture.md",
      callTool: notionCaller("# Architecture\n\nDurable over ephemeral.\n"),
      now: () => new Date("2026-12-07T12:00:00.000Z"),
    });

    expect(result.outcome).toBe("written");
    const text = await readFile(
      join(root, "docs/external/architecture.md"),
      "utf8",
    );
    expect(text).toContain("source_url:");
    expect(text).toContain(PAGE_URL);
    expect(text).toContain("source_revision:");
    expect(text).toContain("Durable over ephemeral.");

    const configRaw = await readFile(
      join(root, ".orto", "config.json"),
      "utf8",
    );
    expect(configRaw).toContain(`ext:notion:${PAGE_ID}`);
  });

  it("no-ops when revision is unchanged", async () => {
    const root = await setupProject();
    roots.push(root);

    await runImport({
      cwd: root,
      urlOrId: PAGE_URL,
      add: true,
      to: "docs/external/architecture.md",
      callTool: notionCaller("# Architecture\n\nFirst.\n", "rev-1"),
      now: () => new Date("2026-12-07T12:00:00.000Z"),
    });

    const second = await runImport({
      cwd: root,
      urlOrId: `ext:notion:${PAGE_ID}`,
      callTool: notionCaller("# Architecture\n\nChanged body ignored.\n", "rev-1"),
      now: () => new Date("2026-12-07T13:00:00.000Z"),
    });

    expect(second.outcome).toBe("unchanged");
    const text = await readFile(
      join(root, "docs/external/architecture.md"),
      "utf8",
    );
    expect(text).toContain("First.");
    expect(text).not.toContain("Changed body ignored.");
  });

  it("refuses secret-bearing content before write", async () => {
    const root = await setupProject();
    roots.push(root);

    await expect(
      runImport({
        cwd: root,
        urlOrId: PAGE_URL,
        add: true,
        to: "docs/external/architecture.md",
        callTool: notionCaller(
          "api_key=sk-live-abcdefghijklmnopqrstuvwxyz\n",
        ),
      }),
    ).rejects.toThrow(/secret pattern/i);

    await expect(
      readFile(join(root, "docs/external/architecture.md"), "utf8"),
    ).rejects.toThrow();
  });
});
