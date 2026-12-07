import { describe, expect, it } from "vitest";
import {
  formatDecisionMetricsLines,
  formatDecisionTraceLine,
} from "./decision-trace.js";

describe("decision trace", () => {
  it("formats a one-line trace without secret body text", () => {
    const line = formatDecisionTraceLine(
      {
        documentId: "orto:docs/adr/0001.md#document",
        questionId: "relation",
        choice: "supersedes",
        probability: 0.91,
        threshold: 0.8,
        action: "link",
        source: "judge",
        path: "docs/adr/0001.md",
      },
      { dryRun: true },
    );
    expect(line).toContain("[dry-run] trace:");
    expect(line).toContain("question=relation");
    expect(line).toContain("choice=supersedes");
    expect(line).toContain("p=0.91");
    expect(line).toContain("threshold=0.80");
    expect(line).toContain("action=link");
    expect(line).toContain("source=judge");
  });

  it("formats run metrics", () => {
    const lines = formatDecisionMetricsLines(
      {
        judgeCalls: 3,
        codeKeep: 2,
        codeSkip: 4,
        linksAccepted: 1,
        linksRejectedUnderThreshold: 1,
        review: 1,
        wallTimeMs: 12,
      },
      { dryRun: true },
    );
    expect(lines[0]).toContain("judge_calls=3");
    expect(lines[0]).toContain("code_keep=2");
    expect(lines[0]).toContain("code_skip=4");
    expect(lines[0]).toContain("links_accepted=1");
    expect(lines[0]).toContain("links_rejected=1");
  });
});
