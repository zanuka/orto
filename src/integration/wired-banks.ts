import type { SharedBankConfig } from "../config/schema.js";
import { buildSingleBankMcpUrl, defaultMcpServerName } from "./mcp-url.js";

export type WiredBankRole = "project" | "shared";

export interface WiredBank {
  bankId: string;
  role: WiredBankRole;
  description: string;
  serverName: string;
  mcpUrl: string;
}

export function listWiredBanks(input: {
  bankId: string;
  baseUrl: string;
  projectName: string;
  projectServerName?: string;
  projectMcpUrl?: string;
  sharedBanks?: readonly SharedBankConfig[];
}): WiredBank[] {
  const project: WiredBank = {
    bankId: input.bankId,
    role: "project",
    description: `Project bank for ${input.projectName} (architecture, decisions, standards for this repo).`,
    serverName: input.projectServerName ?? defaultMcpServerName(input.bankId),
    mcpUrl:
      input.projectMcpUrl ??
      buildSingleBankMcpUrl(input.baseUrl, input.bankId),
  };

  const seen = new Set<string>([input.bankId]);
  const shared: WiredBank[] = [];
  for (const entry of input.sharedBanks ?? []) {
    if (seen.has(entry.bankId)) {
      continue;
    }
    seen.add(entry.bankId);
    shared.push({
      bankId: entry.bankId,
      role: "shared",
      description:
        entry.description?.trim() ||
        `Shared bank \`${entry.bankId}\` (read-only from this project).`,
      serverName: defaultMcpServerName(entry.bankId),
      mcpUrl: buildSingleBankMcpUrl(input.baseUrl, entry.bankId),
    });
  }

  return [project, ...shared];
}

export function sharedBankNotes(banks: readonly WiredBank[]): string[] {
  const shared = banks.filter((bank) => bank.role === "shared");
  if (shared.length === 0) {
    return [];
  }
  return [
    "Shared banks are read-only from this project: recall/reflect only; never MCP-retain, seed, or store into them from here.",
    ...shared.map(
      (bank) =>
        `Shared bank ${bank.serverName} (${bank.bankId}): ${bank.description}`,
    ),
  ];
}
