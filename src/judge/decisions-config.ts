import type { JudgeConfig } from "../config/schema.js";

export const DEFAULT_CANDIDATE_TOP_K = 5;
export const HARD_MAX_CANDIDATE_TOP_K = 8;

export interface JudgeDecisionsConfig {
  candidateTopK: number;
  relationThreshold: number;
  maxJudgeCalls?: number;
  borderlineOnly: boolean;
}

export function resolveJudgeDecisions(input: {
  judge?: JudgeConfig;
  confidence: number;
  borderlineOnlyDefault?: boolean;
}): JudgeDecisionsConfig {
  const raw = input.judge?.decisions;
  const topK = clampTopK(raw?.candidateTopK ?? DEFAULT_CANDIDATE_TOP_K);
  const relationThreshold =
    raw?.relationThreshold !== undefined && Number.isFinite(raw.relationThreshold)
      ? clampUnit(raw.relationThreshold)
      : clampUnit(input.confidence);
  const borderlineOnly =
    raw?.borderlineOnly !== undefined
      ? Boolean(raw.borderlineOnly)
      : (input.borderlineOnlyDefault ?? true);
  const out: JudgeDecisionsConfig = {
    candidateTopK: topK,
    relationThreshold,
    borderlineOnly,
  };
  if (
    raw?.maxJudgeCalls !== undefined &&
    Number.isFinite(raw.maxJudgeCalls) &&
    raw.maxJudgeCalls > 0
  ) {
    out.maxJudgeCalls = Math.floor(raw.maxJudgeCalls);
  }
  return out;
}

function clampTopK(value: number): number {
  if (!Number.isFinite(value)) {
    return DEFAULT_CANDIDATE_TOP_K;
  }
  const floored = Math.floor(value);
  if (floored < 1) {
    return 1;
  }
  if (floored > HARD_MAX_CANDIDATE_TOP_K) {
    return HARD_MAX_CANDIDATE_TOP_K;
  }
  return floored;
}

function clampUnit(value: number): number {
  if (!Number.isFinite(value)) {
    return 0.8;
  }
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}
