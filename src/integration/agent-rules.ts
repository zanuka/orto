import type { SharedBankConfig } from "../config/schema.js";
import { listWiredBanks } from "./wired-banks.js";

export const AGENTS_BANK_BEGIN = "<!-- orto:hindsight-bank -->";
export const AGENTS_BANK_END = "<!-- /orto:hindsight-bank -->";

export interface AgentRulesInput {
  projectName: string;
  bankId: string;
  baseUrl: string;
  sharedBanks?: readonly SharedBankConfig[];
}

export function buildAgentsBankSection(input: AgentRulesInput): string {
  const banks = listWiredBanks({
    bankId: input.bankId,
    baseUrl: input.baseUrl,
    projectName: input.projectName,
    ...(input.sharedBanks !== undefined
      ? { sharedBanks: input.sharedBanks }
      : {}),
  });
  const project = banks[0]!;
  const shared = banks.filter((bank) => bank.role === "shared");
  const mcpUrl = project.mcpUrl;

  const lines = [
    AGENTS_BANK_BEGIN,
    "",
    "## Project memory bank (Hindsight)",
    "",
    `Prefer the project Hindsight bank \`${input.bankId}\` for durable ${input.projectName} context (architecture, decisions, standards, domain invariants).`,
    "",
    `- Prefer \`reflect\` (or read mental models) for architecture, standards, and "how we work" / playbook questions.`,
    `- Prefer \`recall\` for narrow fact lookup and provenance hunting.`,
    `- Do not use MCP \`retain\` for chat, diffs, scratch notes, or "I just tried X" session junk.`,
    `- For durable knowledge, write or update repo docs/ADRs, then run \`orto seed\` or \`orto store\` into this project's bank \`${input.bankId}\`. This is guidance: Orto does not intercept MCP \`retain\`, so propose a doc change or an \`orto store\` proposal instead of retaining directly.`,
    `- Optional: before recall/reflect, harnesses may call \`judgeNeedsBank\` (\`ORTO_JEV_NEEDS_BANK=1\`; default off) so pure code tasks skip the bank.`,
    `- Optional: after a PR/merge/task summary, harnesses may call \`judgeTaskFollowup\` (\`ORTO_JEV_TASK_FOLLOWUP=1\`; default off) for \`retain_to_bank\` | \`pr_only\` | \`both\` (queue \`orto store\`/\`seed\`, never MCP-retain).`,
    `- Optional: before dispatching multi-agent work, harnesses may call \`judgeEscalateDispatch\` (\`ORTO_JEV_ESCALATE_DISPATCH=1\`; default off) with the distro charter list (Noul \`needs_captain\` + Choice \`crewmate\`; never invent workers).`,
    `- Optional: before seeding a scout/investigation report (\`data/<id>/report.md\`), harnesses may call \`judgeScoutSeedability\` (\`ORTO_JEV_SCOUT_SEEDABILITY=1\`; default off) for \`seed\` | \`skip\` | \`review\`.`,
    `- Optional: when two or more company-brain banks are configured, call \`judgeBankRoute\` (\`ORTO_JEV_BANK_ROUTE=1\`; default off). A single bank never sees that prompt and keeps using \`in_scope\`.`,
    `- Optional: call \`judgeDestinationKind\` (\`ORTO_JEV_DESTINATION_KIND=1\`; default off) to route by knowledge kind. Hindsight stays the default. \`judgeBankRoute\` runs only when the destination stays on Hindsight.`,
    `- Use Hindsight MCP before rediscovering the same facts from scattered docs.`,
    `- MCP endpoint (project bank): \`${mcpUrl}\``,
    `- Treat repo docs and ADRs as source of truth; use the bank as the agent-facing memory of those sources.`,
    `- Do not dump secrets, credentials, or ephemeral chat into the bank.`,
    `- Orto is harness-agnostic: Claude Code, Codex, Cursor, Pi, and other agent workflows share this bank.`,
  ];

  if (shared.length > 0) {
    lines.push(
      "",
      "### Shared banks (read-only)",
      "",
      "This project also reads these banks. They are recall/reflect only from here.",
      "Never MCP-retain, `orto seed`, or `orto store` into a shared bank from this repository.",
      "",
    );
    for (const bank of shared) {
      lines.push(
        `- \`${bank.bankId}\` (\`${bank.serverName}\`): ${bank.description}`,
        `  - MCP: \`${bank.mcpUrl}\``,
      );
    }
  }

  lines.push("", AGENTS_BANK_END, "");
  return lines.join("\n");
}

export function upsertAgentsBankSection(
  existing: string,
  input: AgentRulesInput,
): string {
  const section = buildAgentsBankSection(input).trimEnd();
  const begin = existing.indexOf(AGENTS_BANK_BEGIN);
  const end = existing.indexOf(AGENTS_BANK_END);

  if (begin !== -1 && end !== -1 && end > begin) {
    const before = existing.slice(0, begin).trimEnd();
    const after = existing.slice(end + AGENTS_BANK_END.length).replace(/^\n+/, "");
    const parts = [before, "", section];
    if (after.trim().length > 0) {
      parts.push("", after.trimStart());
    }
    return `${parts.join("\n").trimEnd()}\n`;
  }

  const trimmed = existing.trimEnd();
  if (trimmed.length === 0) {
    return `${section}\n`;
  }
  return `${trimmed}\n\n${section}\n`;
}

export function buildCursorBankRule(input: AgentRulesInput): string {
  const banks = listWiredBanks({
    bankId: input.bankId,
    baseUrl: input.baseUrl,
    projectName: input.projectName,
    ...(input.sharedBanks !== undefined
      ? { sharedBanks: input.sharedBanks }
      : {}),
  });
  const project = banks[0]!;
  const shared = banks.filter((bank) => bank.role === "shared");
  const mcpUrl = project.mcpUrl;

  const lines = [
    "---",
    `description: Prefer the project Hindsight bank (${input.bankId}) for durable context`,
    "alwaysApply: true",
    "---",
    "",
    `# Hindsight bank: ${input.projectName}`,
    "",
    `Use the project memory bank \`${input.bankId}\` via Hindsight MCP when answering questions about architecture, decisions, coding standards, or domain rules.`,
    "",
    `- Prefer \`reflect\` (or mental models) for architecture, standards, and "how we work" questions.`,
    `- Prefer \`recall\` for narrow facts and provenance.`,
    `- Do not MCP-\`retain\` chat, diffs, or session scratch (guidance only: Orto does not intercept MCP \`retain\`). Propose a doc change or an \`orto store\` proposal; persist durable claims with \`orto seed\` / \`orto store\` into \`${input.bankId}\` only.`,
    `- Optional: before recall/reflect, call \`judgeNeedsBank\` when \`ORTO_JEV_NEEDS_BANK=1\` (default off) so pure code tasks skip the bank.`,
    `- Optional: after a PR/merge/task summary, call \`judgeTaskFollowup\` when \`ORTO_JEV_TASK_FOLLOWUP=1\` (default off) for \`retain_to_bank\` | \`pr_only\` | \`both\`.`,
    `- Optional: before dispatching multi-agent work, call \`judgeEscalateDispatch\` when \`ORTO_JEV_ESCALATE_DISPATCH=1\` (default off) with the distro charter list.`,
    `- Optional: before seeding a scout report, call \`judgeScoutSeedability\` when \`ORTO_JEV_SCOUT_SEEDABILITY=1\` (default off).`,
    `- Optional: with two or more configured banks, call \`judgeBankRoute\` when \`ORTO_JEV_BANK_ROUTE=1\` (default off). Single-bank projects keep \`in_scope\`.`,
    `- Optional: call \`judgeDestinationKind\` when \`ORTO_JEV_DESTINATION_KIND=1\` (default off). Unconfigured Mem0 or Graphiti falls back to Hindsight.`,
    `- MCP URL: \`${mcpUrl}\``,
    `- Docs and ADRs remain authoritative; the bank is how agents inherit them across sessions.`,
    `- Never retain secrets or credentials into the bank.`,
    `- Works with Claude Code, Codex, Cursor, Pi, and other agent workflows that speak MCP.`,
  ];

  if (shared.length > 0) {
    lines.push(
      "",
      "## Shared banks (read-only)",
      "",
      "Recall/reflect only. Do not retain, seed, or store into these banks from this project.",
      "",
    );
    for (const bank of shared) {
      lines.push(
        `- \`${bank.bankId}\` (\`${bank.serverName}\`): ${bank.description}`,
        `  - MCP: \`${bank.mcpUrl}\``,
      );
    }
  }

  lines.push("");
  return lines.join("\n");
}
