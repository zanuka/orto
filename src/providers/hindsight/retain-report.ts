import { formatPercent, type RetainItem } from "./client.js";
import type { ThinDocumentReport } from "./thin-documents.js";

/**
 * Rough per-section duration used for the up-front plan estimate, assuming a
 * local extraction model (qwen2.5:7b class). Real time depends on the model.
 */
export const DEFAULT_SECONDS_PER_SECTION = 75;

const MAX_PLAN_FILE_LINES = 15;

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  if (seconds < 60) {
    return `${seconds}s`;
  }
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) {
    return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
  }
  const hours = Math.floor(minutes / 60);
  const restMinutes = minutes % 60;
  return restMinutes === 0 ? `${hours}h` : `${hours}h ${restMinutes}m`;
}

/**
 * Pure: time left from the running average of finished sections. Undefined
 * until the first section completes.
 */
export function estimateRemainingSeconds(
  elapsedSeconds: number,
  completed: number,
  total: number,
): number | undefined {
  if (completed <= 0) {
    return undefined;
  }
  return (elapsedSeconds / completed) * Math.max(0, total - completed);
}

export function sourceOf(item: RetainItem): string {
  return item.metadata?.source ?? item.document_id;
}

export interface RetainPlan {
  sections: number;
  files: number;
  perFile: Array<{ source: string; sections: number }>;
}

export function buildRetainPlan(items: readonly RetainItem[]): RetainPlan {
  const counts = new Map<string, number>();
  for (const item of items) {
    const source = sourceOf(item);
    counts.set(source, (counts.get(source) ?? 0) + 1);
  }
  return {
    sections: items.length,
    files: counts.size,
    perFile: [...counts].map(([source, sections]) => ({ source, sections })),
  };
}

export function formatRetainPlanLines(
  plan: RetainPlan,
  asyncRetain: boolean,
  secondsPerSection: number = DEFAULT_SECONDS_PER_SECTION,
): string[] {
  const lines = [
    `Plan: retain ${plan.sections} section(s) from ${plan.files} file(s) (${asyncRetain ? "async" : "sync"}).`,
  ];
  for (const row of plan.perFile.slice(0, MAX_PLAN_FILE_LINES)) {
    lines.push(`  ${row.source}: ${row.sections} section(s)`);
  }
  if (plan.perFile.length > MAX_PLAN_FILE_LINES) {
    lines.push(`  ... and ${plan.perFile.length - MAX_PLAN_FILE_LINES} more file(s)`);
  }
  lines.push(
    `Estimate: about ${formatDuration(plan.sections * secondsPerSection)} (assumes ~${secondsPerSection}s per section on a local extraction model; yours may differ).`,
  );
  return lines;
}

export function formatSectionProgressLine(input: {
  index: number;
  total: number;
  documentId: string;
  memories: number | undefined;
  seconds: number;
  /** Async: the seconds are the whole file's wait, shared by its sections. */
  perFile?: boolean;
  remainingSeconds: number | undefined;
}): string {
  const memories =
    input.memories === undefined
      ? "memories unknown"
      : `${input.memories} ${input.memories === 1 ? "memory" : "memories"}`;
  const took = input.perFile
    ? `file took ${formatDuration(input.seconds)}`
    : formatDuration(input.seconds);
  const left =
    input.remainingSeconds === undefined || input.remainingSeconds <= 0
      ? ""
      : `  ~${formatDuration(input.remainingSeconds)} left`;
  return `  [${input.index}/${input.total}] ${formatPercent(input.index, input.total)}  done      ${input.documentId} (${memories}, ${took})${left}`;
}

export interface RetainSummaryInput {
  total: number;
  retained: number;
  /** Memories counted for retained sections; undefined counts are skipped. */
  memories: number;
  memoriesUnknown: number;
  elapsedSeconds: number;
  thin: ThinDocumentReport;
  failures: ReadonlyArray<{ documentId: string; message?: string }>;
  declined?: boolean;
}

export function formatRetainSummaryLines(input: RetainSummaryInput): string[] {
  const lines = ["Summary:"];
  lines.push(`  sections retained: ${input.retained} of ${input.total}`);
  lines.push(
    `  memories created: ${input.memories}${input.memoriesUnknown > 0 ? ` (count unavailable for ${input.memoriesUnknown} section(s))` : ""}`,
  );
  const gaps = input.thin.thin.length + input.thin.empty.length;
  lines.push(
    `  thin sections: ${input.thin.repaired.length} re-stored and healthy, ${gaps} gap(s) left`,
  );
  for (const gap of [...input.thin.thin, ...input.thin.empty]) {
    lines.push(`    gap: ${gap.documentId} (${gap.memoryUnitCount} memories)`);
  }
  lines.push(`  failed sections: ${input.failures.length}`);
  for (const failure of input.failures) {
    lines.push(
      `    failed: ${failure.documentId}${failure.message ? ` (${failure.message})` : ""}`,
    );
  }
  lines.push(`  elapsed: ${formatDuration(input.elapsedSeconds)}`);
  return lines;
}
