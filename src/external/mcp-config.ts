import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { OrtoError } from "../utils/errors.js";
import { pathExists, readJsonFile } from "../utils/fs.js";

const StdioServerSchema = z.object({
  command: z.string().min(1),
  args: z.array(z.string()).optional(),
  env: z.record(z.string()).optional(),
  cwd: z.string().optional(),
});

const UrlServerSchema = z.object({
  url: z.string().url(),
  headers: z.record(z.string()).optional(),
});

const HarnessServerSchema = z.union([StdioServerSchema, UrlServerSchema]);

const HarnessMcpConfigSchema = z.object({
  mcpServers: z.record(HarnessServerSchema).default({}),
});

export type HarnessStdioServer = z.infer<typeof StdioServerSchema>;
export type HarnessUrlServer = z.infer<typeof UrlServerSchema>;
export type HarnessMcpServer = z.infer<typeof HarnessServerSchema>;

export interface ResolvedHarnessMcpServer {
  name: string;
  configPath: string;
  server: HarnessMcpServer;
}

export function isStdioServer(
  server: HarnessMcpServer,
): server is HarnessStdioServer {
  return "command" in server;
}

export function isUrlServer(
  server: HarnessMcpServer,
): server is HarnessUrlServer {
  return "url" in server;
}

export function candidateMcpConfigPaths(projectRoot: string): string[] {
  const paths: string[] = [];
  const fromEnv = process.env.ORTO_MCP_CONFIG?.trim();
  if (fromEnv) {
    paths.push(isAbsolute(fromEnv) ? fromEnv : resolve(projectRoot, fromEnv));
  }
  paths.push(join(projectRoot, ".cursor", "mcp.json"));
  paths.push(join(homedir(), ".cursor", "mcp.json"));
  return paths;
}

export async function loadHarnessMcpConfig(
  configPath: string,
): Promise<Record<string, HarnessMcpServer> | undefined> {
  if (!(await pathExists(configPath))) {
    return undefined;
  }
  const raw = await readJsonFile<unknown>(configPath);
  const parsed = HarnessMcpConfigSchema.safeParse(raw);
  if (!parsed.success) {
    throw new OrtoError(
      `Invalid MCP config at ${configPath}`,
      "Fix mcpServers entries (command/args/env or url/headers) and retry.",
    );
  }
  return parsed.data.mcpServers;
}

export async function resolveHarnessMcpServer(input: {
  projectRoot: string;
  serverName: string;
}): Promise<ResolvedHarnessMcpServer> {
  const looked: string[] = [];
  for (const configPath of candidateMcpConfigPaths(input.projectRoot)) {
    looked.push(configPath);
    const servers = await loadHarnessMcpConfig(configPath);
    if (!servers) {
      continue;
    }
    const server = servers[input.serverName];
    if (server) {
      return { name: input.serverName, configPath, server };
    }
  }

  throw new OrtoError(
    `MCP server "${input.serverName}" was not found in harness MCP config.`,
    `Looked in: ${looked.join(", ")}. Set externalSources.mcp.<provider>.serverName to a key that exists there, or point ORTO_MCP_CONFIG at your mcp.json.`,
  );
}
