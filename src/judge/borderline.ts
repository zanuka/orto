import { createHash } from "node:crypto";
import type { CandidateFact, KnowledgeKind } from "../extractor/types.js";

export type BorderlineDisposition = "code-keep" | "code-skip" | "borderline";

export interface BorderlineDecision {
  disposition: BorderlineDisposition;
  reason: string;
}

const HARD_NOISE_HEADINGS =
  /^(changelog|license|install(ation)?|getting started|quick start|contributing|table of contents|toc|status)\b/i;

const DURABLE_HEADING =
  /\b(adr|decision|architecture|invariant|standard|principle|constraint|non[- ]?negotiable|domain model)\b/i;

const CODE_KEEP_KINDS = new Set<KnowledgeKind>([
  "decision",
  "architecture",
  "standard",
  "domain",
]);

export function normalizeSectionText(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}

export function sectionContentHash(text: string): string {
  return createHash("sha256").update(normalizeSectionText(text)).digest("hex");
}

export function classifyBorderline(input: {
  fact: CandidateFact;
  heuristicKept: boolean;
  borderlineOnly: boolean;
  retainedFactIds?: ReadonlySet<string>;
  seenContentHashes?: ReadonlySet<string>;
}): BorderlineDecision {
  if (!input.borderlineOnly) {
    return { disposition: "borderline", reason: "borderlineOnly disabled" };
  }

  const contentHash = sectionContentHash(input.fact.content);
  if (input.seenContentHashes?.has(contentHash)) {
    return {
      disposition: "code-skip",
      reason: "exact normalized-text duplicate",
    };
  }

  if (input.retainedFactIds?.has(input.fact.id)) {
    return {
      disposition: "code-skip",
      reason: "document_id already retained",
    };
  }

  const heading = input.fact.title.trim();
  const hardNoise = HARD_NOISE_HEADINGS.test(heading);

  if (!input.heuristicKept) {
    if (hardNoise) {
      return {
        disposition: "code-skip",
        reason: "hard-noise heading already dropped by heuristic",
      };
    }
    return { disposition: "borderline", reason: "heuristic skip needs review" };
  }

  if (input.fact.provenance.kind === "adr" && input.fact.score >= 10) {
    return {
      disposition: "code-keep",
      reason: "allowlisted ADR kept by heuristic",
    };
  }

  if (
    CODE_KEEP_KINDS.has(input.fact.knowledgeKind) &&
    input.fact.score >= 6 &&
    DURABLE_HEADING.test(heading)
  ) {
    return {
      disposition: "code-keep",
      reason: "clear durable heading kept by heuristic",
    };
  }

  return { disposition: "borderline", reason: "uncertain middle" };
}

export function bankKindForCodeKeep(
  fact: CandidateFact,
): { id: string; tags: string[] } | undefined {
  switch (fact.knowledgeKind) {
    case "decision":
      return { id: "adr", tags: ["knowledge:decision"] };
    case "architecture":
      return { id: "architecture", tags: ["knowledge:architecture"] };
    case "standard":
      return { id: "standard", tags: ["knowledge:standard"] };
    case "domain":
      return { id: "invariant", tags: ["knowledge:domain"] };
    default:
      return undefined;
  }
}
