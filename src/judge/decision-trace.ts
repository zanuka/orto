export type DecisionTraceAction =
  | "retain"
  | "skip"
  | "review"
  | "link"
  | "code-keep"
  | "code-skip";

export type DecisionTraceSource = "code" | "judge";

export interface DecisionTrace {
  documentId: string;
  questionId: string;
  probability?: number;
  choice?: string;
  threshold: number;
  action: DecisionTraceAction;
  source: DecisionTraceSource;
  fallbackReason?: string;
  path?: string;
}

export interface SeedDecisionMetrics {
  judgeCalls: number;
  codeKeep: number;
  codeSkip: number;
  linksAccepted: number;
  linksRejectedUnderThreshold: number;
  review: number;
  wallTimeMs: number;
}

export function formatDecisionTraceLine(
  trace: DecisionTrace,
  options?: { dryRun?: boolean },
): string {
  const prefix = options?.dryRun === true ? "[dry-run] " : "";
  const parts = [
    `${prefix}trace: document_id=${sanitizeToken(trace.documentId)}`,
    `question=${sanitizeToken(trace.questionId)}`,
  ];
  if (trace.choice !== undefined) {
    parts.push(`choice=${sanitizeToken(trace.choice)}`);
  }
  if (trace.probability !== undefined && Number.isFinite(trace.probability)) {
    parts.push(`p=${trace.probability.toFixed(2)}`);
  }
  parts.push(`threshold=${trace.threshold.toFixed(2)}`);
  parts.push(`action=${trace.action}`);
  parts.push(`source=${trace.source}`);
  if (trace.fallbackReason !== undefined && trace.fallbackReason.trim() !== "") {
    parts.push(`fallback=${sanitizeToken(trace.fallbackReason)}`);
  }
  if (trace.path !== undefined && trace.path.trim() !== "") {
    parts.push(`path=${sanitizeToken(trace.path)}`);
  }
  return parts.join(" ");
}

export function formatDecisionMetricsLines(
  metrics: SeedDecisionMetrics,
  options?: { dryRun?: boolean },
): string[] {
  const prefix = options?.dryRun === true ? "[dry-run] " : "";
  return [
    `${prefix}decision metrics: judge_calls=${metrics.judgeCalls} code_keep=${metrics.codeKeep} code_skip=${metrics.codeSkip} links_accepted=${metrics.linksAccepted} links_rejected=${metrics.linksRejectedUnderThreshold} review=${metrics.review} wall_ms=${metrics.wallTimeMs}`,
  ];
}

export function emptyDecisionMetrics(): SeedDecisionMetrics {
  return {
    judgeCalls: 0,
    codeKeep: 0,
    codeSkip: 0,
    linksAccepted: 0,
    linksRejectedUnderThreshold: 0,
    review: 0,
    wallTimeMs: 0,
  };
}

function sanitizeToken(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 240);
}
