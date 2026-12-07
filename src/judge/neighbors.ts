import type { CandidateFact } from "../extractor/types.js";
import type { RecalledObservationText } from "./overlaps.js";
import { HARD_MAX_CANDIDATE_TOP_K } from "./decisions-config.js";
import type { JevOverlap } from "./state.js";

export interface NeighborCandidate extends RecalledObservationText {
  tags?: readonly string[];
  commit?: string;
  sourcePath?: string;
}

export function fuseNeighborCandidates(input: {
  fact: CandidateFact;
  recalled: readonly NeighborCandidate[];
  topK: number;
  local?: readonly NeighborCandidate[];
}): JevOverlap[] {
  const cap = Math.min(
    HARD_MAX_CANDIDATE_TOP_K,
    Math.max(1, Math.floor(input.topK)),
  );
  const factPath = normalizePath(input.fact.provenance.sourcePath);
  const factFamily = documentFamily(input.fact.id);
  const factTags = new Set(input.fact.bankKind?.tags ?? []);
  const factCommit = input.fact.provenance.commit?.trim();

  const scored: Array<{ overlap: JevOverlap; score: number; order: number }> =
    [];
  const seen = new Set<string>();
  const pool = [...input.recalled, ...(input.local ?? [])];

  for (const [order, item] of pool.entries()) {
    const id = item.id.trim();
    const summary = item.text.trim();
    if (id === "" || summary === "" || seen.has(id)) {
      continue;
    }
    seen.add(id);
    let score = Math.max(0, 100 - order);
    const documentId = item.documentId?.trim();
    const sourcePath = item.sourcePath?.trim();
    const pathHint = sourcePath
      ? normalizePath(sourcePath)
      : documentId !== undefined
        ? pathFromDocumentId(documentId)
        : undefined;
    if (pathHint !== undefined && pathHint === factPath) {
      score += 40;
    }
    if (
      documentId !== undefined &&
      documentFamily(documentId) === factFamily
    ) {
      score += 30;
    }
    if (documentId === input.fact.id) {
      score += 20;
    }
    if (item.tags !== undefined && item.tags.length > 0 && factTags.size > 0) {
      for (const tag of item.tags) {
        if (factTags.has(tag) && (tag.startsWith("knowledge:") || tag.startsWith("layer:"))) {
          score += 10;
          break;
        }
      }
    }
    if (
      factCommit !== undefined &&
      factCommit !== "" &&
      item.commit !== undefined &&
      item.commit.trim() !== "" &&
      pathHint === factPath &&
      item.commit.trim() !== factCommit
    ) {
      score += 5;
    }
    const overlap: JevOverlap = { id, summary };
    if (documentId !== undefined && documentId !== "") {
      overlap.documentId = documentId;
    }
    scored.push({ overlap, score, order });
  }

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, cap).map((row) => row.overlap);
}

function normalizePath(path: string): string {
  return path.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
}

function documentFamily(documentId: string): string {
  const hash = documentId.lastIndexOf("#");
  return hash === -1 ? documentId : documentId.slice(0, hash);
}

function pathFromDocumentId(documentId: string): string | undefined {
  const withoutPrefix = documentId.startsWith("orto:")
    ? documentId.slice("orto:".length)
    : documentId;
  const hash = withoutPrefix.lastIndexOf("#");
  const path = hash === -1 ? withoutPrefix : withoutPrefix.slice(0, hash);
  if (path === "") {
    return undefined;
  }
  return normalizePath(path);
}
