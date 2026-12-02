import { describe, expect, it, vi } from "vitest";
import type { HindsightClient, RetainItem } from "./client.js";
import {
  countContentLines,
  isThinDocument,
  repairThinDocuments,
  THIN_MAX_RETRIES,
} from "./thin-documents.js";

const MULTI_RULE = [
  "## Durable over complete",
  "",
  "- Prefer ADRs and standards over temporary notes.",
  "- Skip generated files and lockfiles.",
  "- Never retain secrets.",
  "- Be conservative: missing a fact beats noise.",
  "- Keep provenance for every item.",
  "- Re-seed incrementally.",
].join("\n");

const VISION = "Orto turns knowledge into memory. It stays local. It is a CLI.";

function item(content = MULTI_RULE, id = "orto:STRATEGY.md#durable"): RetainItem {
  return {
    content,
    context: "ctx",
    document_id: id,
    timestamp: "unset",
    metadata: {},
    tags: [],
  };
}

function mockClient(counts: Array<number | undefined>) {
  const queue = [...counts];
  const client = {
    getDocument: vi.fn(async () => {
      const memory_unit_count = queue.shift();
      return memory_unit_count === undefined
        ? undefined
        : { id: "x", memory_unit_count };
    }),
    deleteDocument: vi.fn(async () => ({
      success: true,
      message: "",
      document_id: "x",
      memory_units_deleted: 1,
    })),
    retain: vi.fn(async () => ({ success: true })),
  };
  return client;
}

const quiet = () => {};

describe("isThinDocument", () => {
  it("flags one memory from a long multi-rule section (the collapse)", () => {
    expect(isThinDocument(1, MULTI_RULE)).toBe(true);
    expect(isThinDocument(0, MULTI_RULE)).toBe(true);
  });

  it("does not flag a healthy count", () => {
    expect(isThinDocument(2, MULTI_RULE)).toBe(false);
    expect(isThinDocument(8, MULTI_RULE)).toBe(false);
  });

  it("leaves short connected prose alone (Vision)", () => {
    expect(isThinDocument(1, VISION)).toBe(false);
  });

  it("does not count headings, fences or blank lines", () => {
    const text = "# T\n\n```\na\nb\nc\nd\ne\n```\n\n- one\n- two\n---\n";
    expect(countContentLines(text)).toBe(2);
    expect(countContentLines(MULTI_RULE)).toBe(6);
  });
});

describe("repairThinDocuments", () => {
  it("does not retry when the first store is full", async () => {
    const client = mockClient([8]);
    const report = await repairThinDocuments({
      client: client as unknown as HindsightClient,
      bankId: "b",
      items: [item()],
      log: quiet,
    });
    expect(client.deleteDocument).not.toHaveBeenCalled();
    expect(client.retain).not.toHaveBeenCalled();
    expect(report.thin).toEqual([]);
    expect(report.repaired).toEqual([]);
  });

  it("deletes and re-stores a thin document once, then accepts the full result", async () => {
    const client = mockClient([1, 8]);
    const it1 = item();
    const report = await repairThinDocuments({
      client: client as unknown as HindsightClient,
      bankId: "b",
      items: [it1],
      log: quiet,
    });
    expect(client.deleteDocument).toHaveBeenCalledTimes(1);
    expect(client.deleteDocument).toHaveBeenCalledWith("b", it1.document_id);
    expect(client.retain).toHaveBeenCalledTimes(1);
    expect(client.retain).toHaveBeenCalledWith("b", {
      items: [it1],
      async: false,
    });
    expect(report.repaired).toEqual([
      { documentId: it1.document_id, memoryUnitCount: 8, retries: 1 },
    ]);
    expect(report.thin).toEqual([]);
  });

  it("reports a gap after the retry cap when always thin", async () => {
    const client = mockClient([1, 1, 1]);
    const report = await repairThinDocuments({
      client: client as unknown as HindsightClient,
      bankId: "b",
      items: [item()],
      log: quiet,
    });
    expect(client.deleteDocument).toHaveBeenCalledTimes(THIN_MAX_RETRIES);
    expect(client.retain).toHaveBeenCalledTimes(THIN_MAX_RETRIES);
    expect(report.thin).toHaveLength(1);
    expect(report.thin[0]?.retries).toBe(THIN_MAX_RETRIES);
  });

  it("does not retry a short document with one memory", async () => {
    const client = mockClient([1]);
    const report = await repairThinDocuments({
      client: client as unknown as HindsightClient,
      bankId: "b",
      items: [item(VISION, "orto:STRATEGY.md#vision")],
      log: quiet,
    });
    expect(client.deleteDocument).not.toHaveBeenCalled();
    expect(report.thin).toEqual([]);
  });

  it("reports documents that end with 0 memories", async () => {
    const client = mockClient([0, 0, 0]);
    const report = await repairThinDocuments({
      client: client as unknown as HindsightClient,
      bankId: "b",
      items: [item()],
      log: quiet,
    });
    expect(report.empty).toHaveLength(1);
    expect(report.thin).toEqual([]);
  });

  it("reports a document as lost when the re-store fails after the delete", async () => {
    const client = mockClient([1]);
    client.retain.mockRejectedValueOnce(new Error("boom"));
    const report = await repairThinDocuments({
      client: client as unknown as HindsightClient,
      bankId: "b",
      items: [item()],
      log: quiet,
    });
    expect(report.lost).toEqual(["orto:STRATEGY.md#durable"]);
  });

  it("reports an unreadable count without retrying", async () => {
    const client = mockClient([undefined]);
    const report = await repairThinDocuments({
      client: client as unknown as HindsightClient,
      bankId: "b",
      items: [item()],
      log: quiet,
    });
    expect(report.unchecked).toEqual(["orto:STRATEGY.md#durable"]);
    expect(client.deleteDocument).not.toHaveBeenCalled();
  });
});
