import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { OrtoError } from "../utils/errors.js";
import {
  isStdioServer,
  isUrlServer,
  resolveHarnessMcpServer,
  type HarnessMcpServer,
} from "./mcp-config.js";

export interface McpToolCallResult {
  content: unknown;
  structuredContent?: unknown;
  isError?: boolean;
}

function toolResultText(result: McpToolCallResult): string {
  if (typeof result.structuredContent === "string") {
    return result.structuredContent;
  }
  if (result.structuredContent !== undefined) {
    return JSON.stringify(result.structuredContent);
  }
  if (Array.isArray(result.content)) {
    return result.content
      .map((part) => {
        if (
          typeof part === "object" &&
          part !== null &&
          "text" in part &&
          typeof (part as { text: unknown }).text === "string"
        ) {
          return (part as { text: string }).text;
        }
        return JSON.stringify(part);
      })
      .join("\n");
  }
  if (typeof result.content === "string") {
    return result.content;
  }
  return JSON.stringify(result.content ?? null);
}

export async function withMcpClient<T>(input: {
  projectRoot: string;
  serverName: string;
  run: (callTool: (
    toolName: string,
    args: Record<string, unknown>,
  ) => Promise<unknown>) => Promise<T>;
}): Promise<T> {
  const resolved = await resolveHarnessMcpServer({
    projectRoot: input.projectRoot,
    serverName: input.serverName,
  });
  const client = new Client({ name: "orto", version: "0.1.3" });
  const transport = createTransport(resolved.server);

  try {
    await client.connect(transport);
    return await input.run(async (toolName, args) => {
      let result: McpToolCallResult;
      try {
        result = (await client.callTool({
          name: toolName,
          arguments: args,
        })) as McpToolCallResult;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/unknown tool|tool not found|Method not found/i.test(message)) {
          throw new OrtoError(
            `MCP server "${input.serverName}" does not expose tool "${toolName}".`,
            "Use the official provider MCP server pinned in docs/external-sources.md, or fix externalSources.mcp.*.serverName.",
          );
        }
        throw new OrtoError(
          `MCP tool "${toolName}" failed on server "${input.serverName}": ${message}`,
          "Confirm the harness MCP server is running and authenticated, then retry.",
        );
      }

      if (result.isError) {
        throw new OrtoError(
          `MCP tool "${toolName}" returned an error on server "${input.serverName}".`,
          toolResultText(result).slice(0, 300) ||
            "Check the MCP server logs and retry.",
        );
      }

      if (result.structuredContent !== undefined) {
        return result.structuredContent;
      }
      const text = toolResultText(result);
      try {
        return JSON.parse(text) as unknown;
      } catch {
        return text;
      }
    });
  } finally {
    await client.close().catch(() => undefined);
  }
}

function createTransport(server: HarnessMcpServer) {
  if (isStdioServer(server)) {
    return new StdioClientTransport({
      command: server.command,
      ...(server.args !== undefined ? { args: server.args } : {}),
      ...(server.env !== undefined ? { env: server.env } : {}),
      ...(server.cwd !== undefined ? { cwd: server.cwd } : {}),
      stderr: "pipe",
    });
  }
  if (isUrlServer(server)) {
    const headers = server.headers;
    return new StreamableHTTPClientTransport(new URL(server.url), {
      ...(headers !== undefined
        ? { requestInit: { headers } }
        : {}),
    });
  }
  throw new OrtoError(
    "Unsupported MCP server config shape.",
    "Use command/args/env (stdio) or url/headers (HTTP) in mcp.json.",
  );
}

export async function callHarnessTool(input: {
  projectRoot: string;
  serverName: string;
  toolName: string;
  args: Record<string, unknown>;
}): Promise<unknown> {
  return withMcpClient({
    projectRoot: input.projectRoot,
    serverName: input.serverName,
    run: (callTool) => callTool(input.toolName, input.args),
  });
}
