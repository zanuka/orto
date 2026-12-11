import { describe, expect, it } from "vitest";
import {
  heuristicDenyMcpRetain,
  interpretMcpRetain,
  judgeMcpRetain,
  looksLikeDurableProjectKnowledge,
  looksLikeSessionFluff,
  mcpRetainQuestions,
  MCP_RETAIN_DENY_MESSAGE,
  MCP_RETAIN_PROPOSE_MESSAGE,
} from "./mcp-retain.js";
import type { Judge, JudgeEvaluateInput, JudgeResult } from "./types.js";

const ADR_TEXT = `# ADR 0001: Keep the bank local

## Context

Agents need durable project knowledge.

## Decision

We keep the Hindsight bank on the machine. This architecture decision is a project invariant.
`;

const CHAT_TEXT = `User: can you help debug this?
Assistant: I just tried X and got a stack trace. Here's the output.
User: okay, try this instead
Assistant: Working on it. Let me know if you want a diff.`;

class ScriptedJudge implements Judge {
  readonly id = "jev" as const;
  readonly calls: JudgeEvaluateInput[] = [];
  durable = 0.94;
  fluff = 0.05;
  action = "propose";
  actionConfidence = 0.92;

  async evaluate(input: JudgeEvaluateInput): Promise<JudgeResult> {
    this.calls.push(input);
    return {
      judgeId: "jev",
      answers: {
        is_durable_project_knowledge: { type: "noul", noul: this.durable },
        is_session_fluff: { type: "noul", noul: this.fluff },
        action: {
          type: "choice",
          choice: this.action,
          probabilities: { [this.action]: this.actionConfidence },
          confidence: this.actionConfidence,
        },
      },
    };
  }
}

describe("mcp retain guardrail", () => {
  it("asks durable, fluff, and action questions", () => {
    expect(Object.keys(mcpRetainQuestions())).toEqual([
      "is_durable_project_knowledge",
      "is_session_fluff",
      "action",
    ]);
  });

  it("heuristically denies chat-shaped retain payloads", () => {
    expect(looksLikeSessionFluff(CHAT_TEXT)).toBe(true);
    const decision = heuristicDenyMcpRetain(CHAT_TEXT);
    expect(decision.verdict).toBe("deny");
    expect(decision.source).toBe("heuristic");
    expect(decision.agentMessage).toBe(MCP_RETAIN_DENY_MESSAGE);
  });

  it("heuristically proposes (never allows) ADR-shaped retain payloads", () => {
    expect(looksLikeDurableProjectKnowledge(ADR_TEXT)).toBe(true);
    const decision = heuristicDenyMcpRetain(ADR_TEXT);
    expect(decision.verdict).toBe("propose");
    expect(decision.verdict).not.toBe("allow");
    expect(decision.source).toBe("heuristic");
    expect(decision.agentMessage).toBe(MCP_RETAIN_PROPOSE_MESSAGE);
    expect(decision.agentMessage).toContain("--propose-from-paths");
  });

  it("defaults to deny when the payload is ambiguous", () => {
    const decision = heuristicDenyMcpRetain(
      "Some notes about tomorrow's meeting agenda items.",
    );
    expect(decision.verdict).toBe("deny");
  });

  it("proposes a confident durable ADR when the judge is on", async () => {
    const judge = new ScriptedJudge();
    const decision = await judgeMcpRetain({
      text: ADR_TEXT,
      judge,
      confidence: 0.8,
    });
    expect(decision.verdict).toBe("propose");
    expect(decision.source).toBe("jev");
    expect(judge.calls[0]?.questions).toEqual(mcpRetainQuestions());
  });

  it("denies confident session fluff even if action says propose", () => {
    const decision = interpretMcpRetain({
      confidence: 0.8,
      answers: {
        is_durable_project_knowledge: { type: "noul", noul: 0.2 },
        is_session_fluff: { type: "noul", noul: 0.95 },
        action: {
          type: "choice",
          choice: "propose",
          probabilities: { propose: 0.9 },
          confidence: 0.9,
        },
      },
    });
    expect(decision.verdict).toBe("deny");
    expect(decision.reason).toBe("session fluff");
  });

  it("denies a confident propose action without confident durability", () => {
    const decision = interpretMcpRetain({
      confidence: 0.8,
      answers: {
        is_durable_project_knowledge: { type: "noul", noul: 0.5 },
        is_session_fluff: { type: "noul", noul: 0.1 },
        action: {
          type: "choice",
          choice: "propose",
          probabilities: { propose: 0.91 },
          confidence: 0.91,
        },
      },
    });
    expect(decision.verdict).toBe("deny");
    expect(decision.reason).toBe("propose without confident durability");
  });

  it("treats a legacy allow action as unknown and denies it", () => {
    const decision = interpretMcpRetain({
      confidence: 0.8,
      answers: {
        is_durable_project_knowledge: { type: "noul", noul: 0.95 },
        is_session_fluff: { type: "noul", noul: 0.05 },
        action: {
          type: "choice",
          choice: "allow",
          probabilities: { allow: 0.95 },
          confidence: 0.95,
        },
      },
    });
    expect(decision.verdict).toBe("deny");
  });

  it("denies secret payloads on heuristic and Jev paths without calling Jev", async () => {
    const secretText = `${ADR_TEXT}\nAPI_KEY=sk-abcdefghijklmnopqrstuvwxyz0123456789`;
    expect(heuristicDenyMcpRetain(secretText).verdict).toBe("deny");
    const judge = new ScriptedJudge();
    const decision = await judgeMcpRetain({
      text: secretText,
      judge,
      confidence: 0.8,
    });
    expect(decision.verdict).toBe("deny");
    expect(judge.calls).toHaveLength(0);
  });

  it("denies chat-shaped payloads on the Jev path", async () => {
    const judge = new ScriptedJudge();
    judge.durable = 0.1;
    judge.fluff = 0.95;
    judge.action = "deny";
    const decision = await judgeMcpRetain({
      text: CHAT_TEXT,
      judge,
      confidence: 0.8,
    });
    expect(decision.verdict).toBe("deny");
  });

  it("defaults to deny on low-confidence action", () => {
    const decision = interpretMcpRetain({
      confidence: 0.8,
      answers: {
        is_durable_project_knowledge: { type: "noul", noul: 0.7 },
        is_session_fluff: { type: "noul", noul: 0.3 },
        action: {
          type: "choice",
          choice: "propose",
          probabilities: { propose: 0.4 },
          confidence: 0.4,
        },
      },
    });
    expect(decision.verdict).toBe("deny");
    expect(decision.reason).toContain("default deny");
  });

  it("uses the heuristic path when the judge is off", async () => {
    const decision = await judgeMcpRetain({
      text: CHAT_TEXT,
      confidence: 0.8,
    });
    expect(decision.source).toBe("heuristic");
    expect(decision.verdict).toBe("deny");
  });
});
