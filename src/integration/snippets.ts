import type { SharedBankConfig } from "../config/schema.js";
import { buildBankRoutePolicyNotes } from "./bank-route-policy.js";
import { buildDestinationKindPolicyNotes } from "./destination-kind-policy.js";
import { buildEscalateDispatchPolicyNotes } from "./escalate-dispatch-policy.js";
import { buildNeedsBankPolicyNotes } from "./needs-bank-policy.js";
import { buildScoutSeedabilityPolicyNotes } from "./scout-seedability-policy.js";
import { buildTaskFollowupPolicyNotes } from "./task-followup-policy.js";
import {
  listWiredBanks,
  sharedBankNotes,
  type WiredBank,
} from "./wired-banks.js";

export type McpHarness =
  | "cursor"
  | "claude-code"
  | "claude-desktop"
  | "roo"
  | "codex"
  | "pi"
  | "kiro"
  | "firstmate";

export const ALL_HARNESSES: readonly McpHarness[] = [
  "cursor",
  "claude-code",
  "claude-desktop",
  "roo",
  "codex",
  "pi",
  "kiro",
  "firstmate",
] as const;

export interface McpSnippetInput {
  baseUrl: string;
  bankId: string;
  projectName: string;
  serverName?: string;
  mcpUrl?: string;
  sharedBanks?: readonly SharedBankConfig[];
  includeAuth?: boolean;
  apiKeyEnvVar?: string;
  apiKeyLiteral?: string;
}

export interface McpSnippet {
  harness: McpHarness;
  title: string;
  targetPath: string;
  format: "json" | "toml" | "shell";
  body: string;
  notes: string[];
}

const DEFAULT_API_KEY_ENV = "ORTO_HINDSIGHT_API_KEY";

export function parseHarnessList(raw: string | undefined): McpHarness[] {
  if (!raw || raw.trim() === "" || raw.trim().toLowerCase() === "all") {
    return [...ALL_HARNESSES];
  }
  const parts = raw.split(",").map((p) => p.trim().toLowerCase()).filter(Boolean);
  const out: McpHarness[] = [];
  for (const part of parts) {
    if (!isMcpHarness(part)) {
      throw new Error(
        `Unknown harness "${part}". Use: ${ALL_HARNESSES.join(", ")}, or all.`,
      );
    }
    if (!out.includes(part)) {
      out.push(part);
    }
  }
  return out;
}

function isMcpHarness(value: string): value is McpHarness {
  return (ALL_HARNESSES as readonly string[]).includes(value);
}

export function generateMcpSnippets(input: McpSnippetInput): McpSnippet[] {
  const banks = listWiredBanks({
    bankId: input.bankId,
    baseUrl: input.baseUrl,
    projectName: input.projectName,
    ...(input.serverName !== undefined
      ? { projectServerName: input.serverName }
      : {}),
    ...(input.mcpUrl !== undefined ? { projectMcpUrl: input.mcpUrl } : {}),
    ...(input.sharedBanks !== undefined
      ? { sharedBanks: input.sharedBanks }
      : {}),
  });
  const project = banks[0]!;
  const headers = buildHeaders(input);
  const cursorHeaders = buildCursorHeaders(input);
  const sharedNotes = sharedBankNotes(banks);
  const bankScopeNote =
    banks.length > 1
      ? "Bank-scoped URLs pin tools per bank (project bank + shared read-only banks)."
      : "Single-bank URL pins tools to this project's bank.";

  return [
    {
      harness: "cursor",
      title: "Cursor",
      targetPath: ".cursor/mcp.json",
      format: "json",
      body: JSON.stringify(
        {
          mcpServers: buildJsonServers(banks, cursorHeaders),
        },
        null,
        2,
      ),
      notes: [
        "Project file: .cursor/mcp.json (merge with existing servers if present).",
        "Reload MCP servers in Cursor Settings after writing.",
        "API keys must be in the Cursor process environment (login shell / desktop env), not only an integrated terminal.",
        "Accepted env vars: ORTO_HINDSIGHT_API_KEY or HINDSIGHT_API_KEY.",
        bankScopeNote,
        ...sharedNotes,
        ...buildNeedsBankPolicyNotes(),
        ...buildTaskFollowupPolicyNotes(),
        ...buildEscalateDispatchPolicyNotes(),
        ...buildScoutSeedabilityPolicyNotes(),
        ...buildBankRoutePolicyNotes(),
        ...buildDestinationKindPolicyNotes(),
      ],
    },
    {
      harness: "claude-code",
      title: "Claude Code",
      targetPath: "(claude mcp add)",
      format: "shell",
      body: banks
        .map((bank) => buildClaudeCodeCommand(bank.serverName, bank.mcpUrl, headers))
        .join("\n"),
      notes: [
        "Runs `claude mcp add` for the current project/user scope.",
        bankScopeNote,
        ...sharedNotes,
        ...buildNeedsBankPolicyNotes(),
        ...buildTaskFollowupPolicyNotes(),
        ...buildEscalateDispatchPolicyNotes(),
        ...buildScoutSeedabilityPolicyNotes(),
        ...buildBankRoutePolicyNotes(),
        ...buildDestinationKindPolicyNotes(),
      ],
    },
    {
      harness: "claude-desktop",
      title: "Claude Desktop",
      targetPath: "~/.claude_desktop_config.json",
      format: "json",
      body: JSON.stringify(
        {
          mcpServers: buildJsonServers(banks, headers),
        },
        null,
        2,
      ),
      notes: [
        "Merge into ~/.claude_desktop_config.json under mcpServers.",
        ...sharedNotes,
      ],
    },
    {
      harness: "roo",
      title: "Roo Code",
      targetPath: ".roo/mcp.json",
      format: "json",
      body: JSON.stringify(
        {
          mcpServers: buildJsonServers(banks, headers, "streamable-http"),
        },
        null,
        2,
      ),
      notes: [
        "Project file: .roo/mcp.json (or Edit Project MCP in Roo).",
        'Roo requires type: "streamable-http" for remote HTTP MCP.',
        ...sharedNotes,
      ],
    },
    {
      harness: "codex",
      title: "Codex CLI",
      targetPath: ".codex/config.toml",
      format: "toml",
      body: banks.map((bank) => buildCodexToml(bank.serverName, bank.mcpUrl, input)).join("\n"),
      notes: [
        "Append to ~/.codex/config.toml or project .codex/config.toml.",
        "Codex uses mcp_servers (underscore) and bearer_token_env_var for auth.",
        bankScopeNote,
        ...sharedNotes,
        ...buildNeedsBankPolicyNotes(),
        ...buildTaskFollowupPolicyNotes(),
        ...buildEscalateDispatchPolicyNotes(),
        ...buildScoutSeedabilityPolicyNotes(),
        ...buildBankRoutePolicyNotes(),
        ...buildDestinationKindPolicyNotes(),
      ],
    },
    {
      harness: "pi",
      title: "Pi",
      targetPath: "(pi mcp add -l)",
      format: "shell",
      body: banks
        .map((bank) => buildPiCommand(bank.serverName, bank.mcpUrl, input))
        .join("\n"),
      notes: [
        "Runs `pi mcp add -l` for project-local MCP config (see https://pi.dev/docs/latest/mcp).",
        bankScopeNote,
        ...sharedNotes,
        ...buildNeedsBankPolicyNotes(),
        ...buildTaskFollowupPolicyNotes(),
        ...buildEscalateDispatchPolicyNotes(),
        ...buildScoutSeedabilityPolicyNotes(),
        ...buildBankRoutePolicyNotes(),
        ...buildDestinationKindPolicyNotes(),
      ],
    },
    {
      harness: "kiro",
      title: "Kiro",
      targetPath: ".kiro/settings/mcp.json",
      format: "json",
      body: JSON.stringify(
        {
          mcpServers: buildJsonServers(banks, headers),
        },
        null,
        2,
      ),
      notes: [
        "Workspace: .kiro/settings/mcp.json or ~/.kiro/settings/mcp.json.",
        ...sharedNotes,
        ...buildNeedsBankPolicyNotes(),
        ...buildTaskFollowupPolicyNotes(),
        ...buildEscalateDispatchPolicyNotes(),
        ...buildScoutSeedabilityPolicyNotes(),
        ...buildBankRoutePolicyNotes(),
        ...buildDestinationKindPolicyNotes(),
      ],
    },
    {
      harness: "firstmate",
      title: "Firstmate",
      targetPath: "(claude mcp add, run from the Firstmate home)",
      format: "shell",
      body: buildFirstmateCommand(banks, headers),
      notes: [
        "Optional multi-agent captain workflow. Print-only: run this from the Firstmate home, not from this product repo.",
        "Captain-only: do not wire scouts or ships to this MCP server.",
        "Do not write MCP config into this product repo.",
        "Register this git project in Firstmate separately (this snippet only wires the MCP server).",
        `Seed and store stay on the project bank (${project.bankId}); shared banks are recall/reflect only.`,
        ...sharedNotes,
        ...buildNeedsBankPolicyNotes(),
        ...buildTaskFollowupPolicyNotes(),
        ...buildEscalateDispatchPolicyNotes(),
        ...buildScoutSeedabilityPolicyNotes(),
        ...buildBankRoutePolicyNotes(),
        ...buildDestinationKindPolicyNotes(),
      ],
    },
  ];
}

function buildJsonServers(
  banks: readonly WiredBank[],
  headers: Record<string, string> | undefined,
  type?: string,
): Record<string, Record<string, unknown>> {
  const servers: Record<string, Record<string, unknown>> = {};
  for (const bank of banks) {
    servers[bank.serverName] = {
      ...(type !== undefined ? { type } : {}),
      url: bank.mcpUrl,
      ...(headers ? { headers } : {}),
    };
  }
  return servers;
}

function buildHeaders(
  input: McpSnippetInput,
): Record<string, string> | undefined {
  if (!input.includeAuth) {
    return undefined;
  }
  const envVar = input.apiKeyEnvVar ?? DEFAULT_API_KEY_ENV;
  const value =
    input.apiKeyLiteral !== undefined
      ? `Bearer ${input.apiKeyLiteral}`
      : `Bearer \${${envVar}}`;
  return { Authorization: value };
}

function buildCursorHeaders(
  input: McpSnippetInput,
): Record<string, string> | undefined {
  if (!input.includeAuth) {
    return undefined;
  }
  const envVar = input.apiKeyEnvVar ?? DEFAULT_API_KEY_ENV;
  const value =
    input.apiKeyLiteral !== undefined
      ? `Bearer ${input.apiKeyLiteral}`
      : `Bearer \${env:${envVar}}`;
  return { Authorization: value };
}

function buildClaudeCodeCommand(
  serverName: string,
  mcpUrl: string,
  headers: Record<string, string> | undefined,
): string {
  const parts = [
    "claude",
    "mcp",
    "add",
    "--transport",
    "http",
    serverName,
    mcpUrl,
  ];
  if (headers) {
    for (const [key, value] of Object.entries(headers)) {
      parts.push("--header", `"${key}: ${value}"`);
    }
  }
  return parts.join(" ");
}

function buildFirstmateCommand(
  banks: readonly WiredBank[],
  headers: Record<string, string> | undefined,
): string {
  const lines = ["cd \"$FIRSTMATE_HOME\""];
  for (const bank of banks) {
    lines.push(buildClaudeCodeCommand(bank.serverName, bank.mcpUrl, headers));
  }
  return lines.join("\n");
}

function buildPiCommand(
  serverName: string,
  mcpUrl: string,
  input: McpSnippetInput,
): string {
  const parts = ["pi", "mcp", "add", "-l", serverName, "--url", mcpUrl];
  if (input.includeAuth) {
    const envVar = input.apiKeyEnvVar ?? DEFAULT_API_KEY_ENV;
    parts.push("--bearer-token-env-var", envVar);
  }
  return parts.join(" ");
}

function buildCodexToml(
  serverName: string,
  mcpUrl: string,
  input: McpSnippetInput,
): string {
  const lines = [
    `[mcp_servers.${serverName}]`,
    `url = "${mcpUrl}"`,
  ];
  if (input.includeAuth) {
    const envVar = input.apiKeyEnvVar ?? DEFAULT_API_KEY_ENV;
    if (input.apiKeyLiteral !== undefined) {
      lines.push(
        `http_headers = { Authorization = "Bearer ${escapeToml(
          input.apiKeyLiteral,
        )}" }`,
      );
    } else {
      lines.push(`bearer_token_env_var = "${envVar}"`);
    }
  }
  return `${lines.join("\n")}\n`;
}

function escapeToml(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function filterSnippets(
  snippets: McpSnippet[],
  harnesses: McpHarness[],
): McpSnippet[] {
  const set = new Set(harnesses);
  return snippets.filter((s) => set.has(s.harness));
}
