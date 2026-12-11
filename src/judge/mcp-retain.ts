/*
MCP retain guardrail decides whether an agent may call Hindsight retain mid-session.
Harnesses and future MCP proxies call judgeMcpRetain before forwarding retain.
One Jev call asks whether the payload is durable project knowledge
(is_durable_project_knowledge), whether it is session fluff (is_session_fluff),
and which action to take (propose | deny).

Agents propose and people decide. No outcome here is a direct retain: the
helper never returns allow and never calls retain. Durable, ADR-shaped payloads
return propose, which routes the agent to an ADR or doc change on a branch, or
to an orto store proposal (orto store --propose-from-paths ... --enqueue). Default
deny on fluff or low confidence. Propose needs a confident durability yes.
When the judge is off, or Jev falls back, heuristicDenyMcpRetain still denies
obvious chat-shaped payloads and proposes for clear ADR-shaped markdown.
Secrets are denied before any TypeSafe call.
*/

import { noulBand, type NoulBand } from "./relevance.js";
import {
  assertJevStateSendable,
  containsInlineSecret,
  JEV_SECTION_MAX_CHARS,
} from "./state.js";
import type {
  ChoiceQuestion,
  Judge,
  JudgeAnswer,
  JudgeQuestion,
  NoulQuestion,
} from "./types.js";

export const MCP_RETAIN_ACTIONS = ["propose", "deny"] as const;

export type McpRetainAction = (typeof MCP_RETAIN_ACTIONS)[number];

export type McpRetainVerdict = McpRetainAction;

export interface McpRetainDecision {
  verdict: McpRetainVerdict;
  reason: string;
  agentMessage: string;
  source: "jev" | "heuristic";
  isDurable?: number;
  isDurableBand?: NoulBand;
  isSessionFluff?: number;
  isSessionFluffBand?: NoulBand;
  chosenAction?: string;
  actionConfidence?: number;
}

export const MCP_RETAIN_DENY_MESSAGE =
  "Do not retain mid-session through MCP. Write durable knowledge into repo docs or ADRs, then run `orto seed` or `orto store`.";

export const MCP_RETAIN_PROPOSE_MESSAGE =
  "This looks durable, but do not retain it through MCP. Propose it instead: write the ADR or doc change on a branch for review, or queue an `orto store --propose-from-paths <paths> --enqueue` proposal. A person accepts it into a doc before it becomes project knowledge.";

export function mcpRetainQuestions(): Record<string, JudgeQuestion> {
  return {
    is_durable_project_knowledge: durableQuestion(),
    is_session_fluff: fluffQuestion(),
    action: actionQuestion(),
  };
}

export function heuristicDenyMcpRetain(text: string): McpRetainDecision {
  if (containsInlineSecret(text)) {
    return {
      verdict: "deny",
      reason: "payload matched a secret pattern",
      agentMessage: MCP_RETAIN_DENY_MESSAGE,
      source: "heuristic",
    };
  }

  if (looksLikeSessionFluff(text)) {
    return {
      verdict: "deny",
      reason: "heuristic session fluff",
      agentMessage: MCP_RETAIN_DENY_MESSAGE,
      source: "heuristic",
    };
  }

  if (looksLikeDurableProjectKnowledge(text)) {
    return {
      verdict: "propose",
      reason: "heuristic durable project knowledge",
      agentMessage: MCP_RETAIN_PROPOSE_MESSAGE,
      source: "heuristic",
    };
  }

  return {
    verdict: "deny",
    reason: "heuristic default deny",
    agentMessage: MCP_RETAIN_DENY_MESSAGE,
    source: "heuristic",
  };
}

export function interpretMcpRetain(input: {
  answers: Record<string, JudgeAnswer>;
  confidence: number;
}): McpRetainDecision {
  const durable = readNoul(input.answers.is_durable_project_knowledge);
  const fluff = readNoul(input.answers.is_session_fluff);
  const chosen = readChoice(input.answers.action);
  const durableBand =
    durable === undefined ? undefined : noulBand(durable, input.confidence);
  const fluffBand =
    fluff === undefined ? undefined : noulBand(fluff, input.confidence);
  const actionConfident =
    chosen !== undefined &&
    MCP_RETAIN_ACTIONS.includes(chosen.choice as McpRetainAction) &&
    chosen.confidence + 1e-9 >= input.confidence;

  const base = {
    source: "jev" as const,
    ...(durable !== undefined ? { isDurable: durable } : {}),
    ...(durableBand !== undefined ? { isDurableBand: durableBand } : {}),
    ...(fluff !== undefined ? { isSessionFluff: fluff } : {}),
    ...(fluffBand !== undefined ? { isSessionFluffBand: fluffBand } : {}),
    ...(chosen !== undefined
      ? { chosenAction: chosen.choice, actionConfidence: chosen.confidence }
      : {}),
  };

  if (fluffBand === "yes") {
    return {
      ...base,
      verdict: "deny",
      reason: "session fluff",
      agentMessage: MCP_RETAIN_DENY_MESSAGE,
    };
  }

  if (actionConfident && chosen?.choice === "deny") {
    return {
      ...base,
      verdict: "deny",
      reason: "action deny",
      agentMessage: MCP_RETAIN_DENY_MESSAGE,
    };
  }

  if (
    actionConfident &&
    chosen?.choice === "propose" &&
    durableBand === "yes"
  ) {
    return {
      ...base,
      verdict: "propose",
      reason: "durable project knowledge; propose instead of retaining",
      agentMessage: MCP_RETAIN_PROPOSE_MESSAGE,
    };
  }

  return {
    ...base,
    verdict: "deny",
    reason:
      actionConfident && chosen?.choice === "propose"
        ? "propose without confident durability"
        : `MCP retain below ${input.confidence.toFixed(2)}; default deny`,
    agentMessage: MCP_RETAIN_DENY_MESSAGE,
  };
}

export async function judgeMcpRetain(input: {
  text: string;
  judge?: Judge;
  confidence: number;
}): Promise<McpRetainDecision> {
  if (input.judge === undefined || input.judge.id === "off") {
    return heuristicDenyMcpRetain(input.text);
  }

  if (containsInlineSecret(input.text)) {
    return {
      verdict: "deny",
      reason: "payload matched a secret pattern",
      agentMessage: MCP_RETAIN_DENY_MESSAGE,
      source: "heuristic",
    };
  }

  if (input.judge.id !== "jev") {
    return heuristicDenyMcpRetain(input.text);
  }

  const state = {
    type: "mcp_retain",
    text: input.text.slice(0, JEV_SECTION_MAX_CHARS),
  };

  try {
    assertJevStateSendable(state);
  } catch {
    return heuristicDenyMcpRetain(input.text);
  }

  const result = await input.judge.evaluate({
    state,
    questions: mcpRetainQuestions(),
  });
  if (result.fellBackFromJev === true || result.judgeId !== "jev") {
    return heuristicDenyMcpRetain(input.text);
  }

  return interpretMcpRetain({
    answers: result.answers,
    confidence: input.confidence,
  });
}

export function formatMcpRetainLines(input: {
  decision: McpRetainDecision;
  dryRun?: boolean;
}): string[] {
  const prefix = input.dryRun === true ? "[dry-run] " : "";
  const lines = [
    `${prefix}MCP retain: ${input.decision.verdict} (${input.decision.source})`,
    `${prefix}reason: ${input.decision.reason}`,
    `${prefix}agent: ${input.decision.agentMessage}`,
  ];
  if (
    input.decision.isDurable !== undefined &&
    input.decision.isDurableBand !== undefined
  ) {
    lines.push(
      `${prefix}is_durable_project_knowledge: ${input.decision.isDurable.toFixed(2)} ${input.decision.isDurableBand}`,
    );
  }
  if (
    input.decision.isSessionFluff !== undefined &&
    input.decision.isSessionFluffBand !== undefined
  ) {
    lines.push(
      `${prefix}is_session_fluff: ${input.decision.isSessionFluff.toFixed(2)} ${input.decision.isSessionFluffBand}`,
    );
  }
  if (
    input.decision.chosenAction !== undefined &&
    input.decision.actionConfidence !== undefined
  ) {
    lines.push(
      `${prefix}action: ${input.decision.chosenAction} confidence=${input.decision.actionConfidence.toFixed(2)}`,
    );
  }
  return lines;
}

export function looksLikeSessionFluff(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return true;
  }
  if (trimmed.length < 40 && !/^#+\s/m.test(trimmed)) {
    return true;
  }

  const fluffSignals = [
    /\bi just tried\b/i,
    /\bhere'?s (the|a) (diff|patch|output|stack trace)\b/i,
    /\bas an ai\b/i,
    /\blet me know if\b/i,
    /\bcan you (help|fix|check|debug)\b/i,
    /\bchat transcript\b/i,
    /\b^(user|human|assistant)\s*:/im,
    /\bokay,? (so|i'll|i will)\b/i,
    /\bworking on it\b/i,
    /\btry this instead\b/i,
  ];
  let hits = 0;
  for (const pattern of fluffSignals) {
    if (pattern.test(trimmed)) {
      hits += 1;
    }
  }
  if (hits >= 1 && !looksLikeDurableProjectKnowledge(trimmed)) {
    return true;
  }
  if (/(?:^|\n)(user|human|assistant)\s*:/i.test(trimmed)) {
    const turns = trimmed.match(/(?:^|\n)(?:user|human|assistant)\s*:/gi);
    if ((turns?.length ?? 0) >= 2) {
      return true;
    }
  }
  return false;
}

export function looksLikeDurableProjectKnowledge(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 80) {
    return false;
  }
  const durableSignals = [
    /^#+\s*ADR[\s\-:]/im,
    /^#+\s*.*\bdecision\b/im,
    /^##\s+decision\b/im,
    /^##\s+context\b/im,
    /^##\s+consequences\b/im,
    /\barchitecture decision\b/i,
    /\bwe (decided|chose|selected)\b/i,
    /\bnon-negotiable\b/i,
    /\binvariant\b/i,
    /\bcoding standards?\b/i,
    /\bmodule boundaries?\b/i,
  ];
  let hits = 0;
  for (const pattern of durableSignals) {
    if (pattern.test(trimmed)) {
      hits += 1;
    }
  }
  return hits >= 2 || (hits >= 1 && /^#+\s/m.test(trimmed) && trimmed.length > 200);
}

function durableQuestion(): NoulQuestion {
  return {
    type: "noul",
    instructions:
      "Is this durable project knowledge that belongs in the company bank (decision, invariant, architecture, standard)?",
    criteria: {
      true: "An ADR, architecture note, coding standard, domain invariant, or stable API/ops fact.",
      false: "Chat, a one-off debug dump, a transient diff, or session commentary.",
    },
  };
}

function fluffQuestion(): NoulQuestion {
  return {
    type: "noul",
    instructions:
      "Is this session fluff: chat, a diff dump, scratch notes, or 'I just tried X' commentary?",
    criteria: {
      true: "Conversational agent/user turns, temporary debugging, or mid-session scratch that should not enter the bank.",
      false: "Stable project documentation or a decision record.",
    },
  };
}

function actionQuestion(): ChoiceQuestion {
  return {
    type: "choice",
    instructions: "What should Orto do with this MCP retain attempt?",
    criteria: {
      propose: {
        what: "Do not retain. Route the durable payload to a proposal: an ADR or doc change on a branch, or an orto store proposal for a person to accept.",
        not_for: "Chat, diffs, secrets, or session scratch.",
        examples: [
          "A short ADR body the operator explicitly asked to keep.",
          "A coding standard paragraph that belongs in docs/ first.",
        ],
      },
      deny: {
        what: "Deny MCP retain. The payload is fluff, unsafe, or not bank-worthy.",
        not_for: "Clear durable docs that should be proposed as an ADR or store proposal.",
        examples: [
          "I just tried X and got this stack trace.",
          "User/assistant chat transcript.",
        ],
      },
    },
  };
}

function readNoul(answer: JudgeAnswer | undefined): number | undefined {
  if (
    answer === undefined ||
    answer.type !== "noul" ||
    !Number.isFinite(answer.noul)
  ) {
    return undefined;
  }
  return answer.noul;
}

function readChoice(
  answer: JudgeAnswer | undefined,
): { choice: string; confidence: number } | undefined {
  if (
    answer === undefined ||
    answer.type !== "choice" ||
    typeof answer.choice !== "string" ||
    !Number.isFinite(answer.confidence)
  ) {
    return undefined;
  }
  return { choice: answer.choice, confidence: answer.confidence };
}
