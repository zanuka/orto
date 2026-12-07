import { describe, expect, it } from "vitest";
import { resolveJudgeDecisions } from "./decisions-config.js";

describe("resolveJudgeDecisions", () => {
  it("defaults candidateTopK to 5 and relationThreshold to confidence", () => {
    const resolved = resolveJudgeDecisions({ confidence: 0.8 });
    expect(resolved.candidateTopK).toBe(5);
    expect(resolved.relationThreshold).toBe(0.8);
    expect(resolved.borderlineOnly).toBe(true);
    expect(resolved.maxJudgeCalls).toBeUndefined();
  });

  it("reads judge.decisions from config and hard-caps topK at 8", () => {
    const resolved = resolveJudgeDecisions({
      confidence: 0.8,
      judge: {
        decisions: {
          candidateTopK: 99,
          relationThreshold: 0.7,
          maxJudgeCalls: 10,
          borderlineOnly: false,
        },
      },
    });
    expect(resolved.candidateTopK).toBe(8);
    expect(resolved.relationThreshold).toBe(0.7);
    expect(resolved.maxJudgeCalls).toBe(10);
    expect(resolved.borderlineOnly).toBe(false);
  });
});
