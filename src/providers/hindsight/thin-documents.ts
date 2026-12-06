import type { HindsightClient, RetainItem } from "./client.js";

/**
 * Hindsight's local extraction model (qwen2.5:7b) intermittently ends its fact
 * list after the first fact, so a multi-rule section is stored as one memory.
 * A document is "thin" when it kept at most this many memories...
 */
export const THIN_MAX_MEMORY_UNITS = 1;

/** ...although its content has at least this many prose lines or bullet items. */
export const THIN_MIN_CONTENT_LINES = 5;

/** Delete-and-retain attempts after the first store of a thin document. */
export const THIN_MAX_RETRIES = 2;

/**
 * Count prose lines and bullet items: non-blank lines outside fenced code that
 * are not markdown headings, rules, or table separator rows.
 */
export function countContentLines(content: string): number {
  let count = 0;
  let inFence = false;
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || line === "") {
      continue;
    }
    if (/^#{1,6}(\s|$)/.test(line)) {
      continue;
    }
    if (/^([-*_]\s*){3,}$/.test(line) || /^\|?[\s:|-]+\|?$/.test(line)) {
      continue;
    }
    count += 1;
  }
  return count;
}

/** Pure: a long section whose document kept too few memories. */
export function isThinDocument(
  memoryUnitCount: number,
  content: string,
): boolean {
  return (
    memoryUnitCount <= THIN_MAX_MEMORY_UNITS &&
    countContentLines(content) >= THIN_MIN_CONTENT_LINES
  );
}

export interface DocumentGap {
  documentId: string;
  memoryUnitCount: number;
  /** Delete-and-retain attempts made (0 when the check never retried). */
  retries: number;
}

export interface ThinDocumentReport {
  /** Still thin (1 memory from a long section) after all retries. */
  thin: DocumentGap[];
  /** Ended with 0 memories (long or short section). */
  empty: DocumentGap[];
  /** Thin documents that came out healthy after a retry. */
  repaired: DocumentGap[];
  /** Deleted for a retry, but the second store failed: the document is gone. */
  lost: string[];
  /** Documents whose memory count could not be read. */
  unchecked: string[];
  /** Final memory count per checked document id. */
  counts: Record<string, number>;
}

export function emptyThinDocumentReport(): ThinDocumentReport {
  return {
    thin: [],
    empty: [],
    repaired: [],
    lost: [],
    unchecked: [],
    counts: {},
  };
}

/**
 * Check each stored item's `memory_unit_count`. For a thin document, DELETE it
 * and retain the exact same item again (synchronously), up to
 * THIN_MAX_RETRIES times. Never uses Hindsight `reprocess`, `prune`, or
 * tombstones. Check failures are reported, not thrown.
 */
export async function repairThinDocuments(input: {
  client: HindsightClient;
  bankId: string;
  items: readonly RetainItem[];
  log?: (line: string) => void;
}): Promise<ThinDocumentReport> {
  const { client, bankId } = input;
  const log = input.log ?? ((line: string) => console.log(line));
  const report = emptyThinDocumentReport();

  const countOf = async (documentId: string): Promise<number | undefined> => {
    try {
      const doc = await client.getDocument(bankId, documentId);
      return doc?.memory_unit_count;
    } catch {
      return undefined;
    }
  };

  for (const item of input.items) {
    const id = item.document_id;
    let count = await countOf(id);
    if (count === undefined) {
      report.unchecked.push(id);
      continue;
    }

    let retries = 0;
    let lost = false;
    while (isThinDocument(count, item.content) && retries < THIN_MAX_RETRIES) {
      retries += 1;
      log(
        `  thin      ${id} has ${count} memor${count === 1 ? "y" : "ies"}; deleting and storing again (retry ${retries}/${THIN_MAX_RETRIES})`,
      );
      try {
        await client.deleteDocument(bankId, id);
        await client.retain(bankId, { items: [item], async: false });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        log(`  retry failed for ${id}: ${message}`);
        lost = true;
        break;
      }
      const next = await countOf(id);
      if (next === undefined) {
        lost = true;
        break;
      }
      count = next;
    }

    if (lost) {
      report.lost.push(id);
      continue;
    }
    report.counts[id] = count;
    const gap: DocumentGap = { documentId: id, memoryUnitCount: count, retries };
    if (count === 0) {
      report.empty.push(gap);
    } else if (isThinDocument(count, item.content)) {
      report.thin.push(gap);
    } else if (retries > 0) {
      report.repaired.push(gap);
    }
  }

  return report;
}

export function printThinDocumentReport(
  report: ThinDocumentReport,
  log: (line: string) => void = (line) => console.log(line),
): void {
  if (report.repaired.length > 0) {
    log("");
    log(
      `Re-stored ${report.repaired.length} thin document(s); each now has more memories:`,
    );
    for (const gap of report.repaired) {
      log(
        `  ${gap.documentId}: ${gap.memoryUnitCount} memories after ${gap.retries} retr${gap.retries === 1 ? "y" : "ies"}`,
      );
    }
  }
  if (report.thin.length > 0) {
    log("");
    log(
      `Gaps: ${report.thin.length} long section(s) still stored as a single memory after ${THIN_MAX_RETRIES} retries:`,
    );
    for (const gap of report.thin) {
      log(`  ${gap.documentId}`);
    }
    log("The extraction model dropped facts. Re-run with --force to try again.");
  }
  if (report.empty.length > 0) {
    log("");
    log(`Gaps: ${report.empty.length} document(s) ended with 0 memories:`);
    for (const gap of report.empty) {
      log(`  ${gap.documentId}`);
    }
  }
  if (report.lost.length > 0) {
    log("");
    log(
      `Gaps: ${report.lost.length} document(s) were deleted for a retry and could not be stored again:`,
    );
    for (const id of report.lost) {
      log(`  ${id}`);
    }
    log("Re-run seed or store with --force to store them again.");
  }
  if (report.unchecked.length > 0) {
    log("");
    log(
      `Could not read the memory count for ${report.unchecked.length} document(s); not checked for thin extraction.`,
    );
  }
}
