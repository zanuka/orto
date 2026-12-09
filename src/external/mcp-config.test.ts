import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  candidateMcpConfigPaths,
  resolveHarnessMcpServer,
} from "./mcp-config.js";

describe("mcp-config", () => {
  const roots: string[] = [];
  const previous = process.env.ORTO_MCP_CONFIG;

  afterEach(async () => {
    if (previous === undefined) {
      delete process.env.ORTO_MCP_CONFIG;
    } else {
      process.env.ORTO_MCP_CONFIG = previous;
    }
    await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
    roots.length = 0;
  });

  it("prefers ORTO_MCP_CONFIG then project then home paths", () => {
    process.env.ORTO_MCP_CONFIG = "/tmp/custom-mcp.json";
    const paths = candidateMcpConfigPaths("/repo");
    expect(paths[0]).toBe("/tmp/custom-mcp.json");
    expect(paths[1]).toBe(join("/repo", ".cursor", "mcp.json"));
  });

  it("resolves a named server from project mcp.json", async () => {
    const root = await mkdtemp(join(tmpdir(), "orto-mcp-cfg-"));
    roots.push(root);
    delete process.env.ORTO_MCP_CONFIG;
    await mkdir(join(root, ".cursor"), { recursive: true });
    await writeFile(
      join(root, ".cursor", "mcp.json"),
      JSON.stringify({
        mcpServers: {
          notion: { url: "https://mcp.notion.com/mcp" },
        },
      }),
      "utf8",
    );

    const resolved = await resolveHarnessMcpServer({
      projectRoot: root,
      serverName: "notion",
    });
    expect(resolved.name).toBe("notion");
    expect("url" in resolved.server && resolved.server.url).toBe(
      "https://mcp.notion.com/mcp",
    );
  });
});
