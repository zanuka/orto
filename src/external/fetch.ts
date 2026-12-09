import type { ExternalProvider } from "../config/schema.js";
import { OrtoError } from "../utils/errors.js";
import { callHarnessTool, withMcpClient } from "./client.js";
import type { ExternalPageRead, ExternalToolCaller } from "./contract.js";
import { fetchConfluencePage } from "./confluence.js";
import { fetchGoogleDocsPage } from "./gdocs.js";
import { fetchNotionPage } from "./notion.js";

export async function fetchExternalPage(input: {
  projectRoot: string;
  provider: ExternalProvider;
  serverName: string;
  url: string;
  callTool?: ExternalToolCaller;
}): Promise<ExternalPageRead> {
  const callTool: ExternalToolCaller =
    input.callTool ??
    (async (serverName, toolName, args) =>
      callHarnessTool({
        projectRoot: input.projectRoot,
        serverName,
        toolName,
        args,
      }));

  const run = async (toolCaller: ExternalToolCaller) => {
    switch (input.provider) {
      case "notion":
        return fetchNotionPage({
          url: input.url,
          serverName: input.serverName,
          callTool: toolCaller,
        });
      case "confluence":
        return fetchConfluencePage({
          url: input.url,
          serverName: input.serverName,
          callTool: toolCaller,
        });
      case "gdocs":
        return fetchGoogleDocsPage({
          url: input.url,
          serverName: input.serverName,
          callTool: toolCaller,
        });
      default: {
        const _exhaustive: never = input.provider;
        throw new OrtoError(
          `Unsupported external provider: ${String(_exhaustive)}`,
          "Use notion, confluence, or gdocs.",
        );
      }
    }
  };

  if (input.callTool) {
    return run(input.callTool);
  }

  return withMcpClient({
    projectRoot: input.projectRoot,
    serverName: input.serverName,
    run: async (tool) =>
      run(async (_serverName, toolName, args) => tool(toolName, args)),
  });
}
