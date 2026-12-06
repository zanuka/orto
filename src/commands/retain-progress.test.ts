import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HindsightClient, RetainItem } from "../providers/hindsight/client.js";
import {
  estimateRemainingSeconds,
  formatDuration,
  formatRetainPlanLines,
  buildRetainPlan,
} from "../providers/hindsight/retain-report.js";
import { promptYesNo } from "../utils/prompt.js";
import { retainDecisions, retainExitFailed, retainPreparedItems } from "./seed.js";

const LONG_CONTENT = [
  "# Section",
  "- rule one",
  "- rule two",
  "- rule three",
  "- rule four",
  "- rule five",
].join("\n");

function item(id: string, source: string, content = "short"): RetainItem {
  return {
    content,
    context: "ctx",
    document_id: id,
    timestamp: "unset",
    metadata: { source },
    tags: [],
  };
}

interface FakeOptions {
  /** document_id -> number of retain calls that should fail before success. */
  failTimes?: Record<string, number>;
  /** document_id -> memory count returned by getDocument. */
  counts?: Record<string, number>;
}

function fakeClient(options: FakeOptions = {}) {
  const retainCalls: string[] = [];
  const deleteCalls: string[] = [];
  const failuresLeft = new Map(Object.entries(options.failTimes ?? {}));
  const client = {
    async retain(_bank: string, request: { items: RetainItem[]; async?: boolean }) {
      for (const it of request.items) {
        retainCalls.push(it.document_id);
        const left = failuresLeft.get(it.document_id) ?? 0;
        if (left > 0) {
          failuresLeft.set(it.document_id, left - 1);
          throw new Error(`boom ${it.document_id}`);
        }
      }
      return { success: true, operation_id: "op-1" };
    },
    async getDocument(_bank: string, id: string) {
      return { id, memory_unit_count: options.counts?.[id] ?? 3 };
    },
    async deleteDocument(_bank: string, id: string) {
      deleteCalls.push(id);
    },
    async getOperationStatus(_bank: string, id: string) {
      return { id, status: "completed" };
    },
  };
  return { client: client as unknown as HindsightClient, retainCalls, deleteCalls };
}

describe("retain-report helpers", () => {
  it("formats durations", () => {
    expect(formatDuration(8)).toBe("8s");
    expect(formatDuration(72)).toBe("1m 12s");
    expect(formatDuration(120)).toBe("2m");
    expect(formatDuration(3900)).toBe("1h 5m");
  });

  it("estimates the remaining time from the running average", () => {
    expect(estimateRemainingSeconds(0, 0, 10)).toBeUndefined();
    expect(estimateRemainingSeconds(100, 2, 10)).toBe(400);
    expect(estimateRemainingSeconds(100, 10, 10)).toBe(0);
  });

  it("prints the plan with files, sections, and the stated estimate assumption", () => {
    const plan = buildRetainPlan([
      item("a#1", "a.md"),
      item("a#2", "a.md"),
      item("b#1", "b.md"),
    ]);
    expect(plan).toMatchObject({ sections: 3, files: 2 });
    const lines = formatRetainPlanLines(plan, false);
    expect(lines[0]).toBe("Plan: retain 3 section(s) from 2 file(s) (sync).");
    expect(lines).toContain("  a.md: 2 section(s)");
    expect(lines.join("\n")).toContain("~75s per section");
  });
});

describe("retainExitFailed", () => {
  it("fails when a section failed", () => {
    expect(retainExitFailed({ failed: 1, attempted: 3, retained: 2 })).toBe(true);
  });
  it("fails when retains were attempted and nothing was retained", () => {
    expect(retainExitFailed({ failed: 0, attempted: 3, retained: 0 })).toBe(true);
  });
  it("passes when everything was retained, or nothing was attempted", () => {
    expect(retainExitFailed({ failed: 0, attempted: 3, retained: 3 })).toBe(false);
    expect(retainExitFailed({ failed: 0, attempted: 0, retained: 0 })).toBe(false);
  });
});

describe("retainDecisions", () => {
  it("never prompts with --yes, even in a TTY", () => {
    expect(retainDecisions({ yes: true, interactive: true }).interactive).toBe(false);
  });
  it("prompts only when the session is interactive", () => {
    expect(retainDecisions({ interactive: true }).interactive).toBe(true);
    expect(retainDecisions({ interactive: false }).interactive).toBe(false);
  });
});

describe("promptYesNo", () => {
  /** Feed one line per prompt (a TTY delivers lines one at a time), then EOF. */
  async function ask(...lines: string[]): Promise<boolean> {
    const stdin = new PassThrough();
    const stdout = new PassThrough();
    lines.forEach((line, index) => {
      setTimeout(() => stdin.write(`${line}\n`), 20 * (index + 1));
    });
    setTimeout(() => stdin.end(), 20 * (lines.length + 1));
    return promptYesNo("Proceed?", {
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout,
    });
  }

  it("accepts yes and no, and blank means no", async () => {
    expect(await ask("y")).toBe(true);
    expect(await ask("YES")).toBe(true);
    expect(await ask("n")).toBe(false);
    expect(await ask("")).toBe(false);
  });

  it("asks again on an invalid answer and answers no on closed input", async () => {
    expect(await ask("maybe", "y")).toBe(true);
    expect(await ask()).toBe(false);
  });
});

describe("retainPreparedItems", () => {
  let logs: string[];
  let errors: string[];

  beforeEach(() => {
    logs = [];
    errors = [];
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      logs.push(args.join(" "));
    });
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => {
      errors.push(args.join(" "));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function clock(stepMs: number): () => number {
    let t = 0;
    return () => {
      t += stepMs;
      return t;
    };
  }

  const items = [item("a#1", "a.md"), item("a#2", "a.md"), item("b#1", "b.md")];

  it("prints the plan, per-section memories and seconds, a time estimate after the first section, and a summary", async () => {
    const { client } = fakeClient({ counts: { "a#1": 4, "a#2": 1, "b#1": 2 } });
    const result = await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      now: clock(10_000),
    });

    const out = logs.join("\n");
    expect(out).toContain("Plan: retain 3 section(s) from 2 file(s) (sync).");
    expect(out).toMatch(/\[1\/3\] 33%  done +a#1 \(4 memories, \d+s\)  ~[\dhms ]+ left/);
    expect(out).toMatch(/\[2\/3\] 67%  done +a#2 \(1 memory, /);
    // The last section has nothing left to estimate.
    expect(out).toMatch(/\[3\/3\] 100%  done +b#1 \(2 memories, \d+s\)\n/);
    expect(out).toContain("sections retained: 3 of 3");
    expect(out).toContain("memories created: 7");
    expect(out).toContain("failed sections: 0");
    expect(result).toMatchObject({ failed: 0, attempted: 3, declined: false });
  });

  it("does not prompt without a TTY: the confirm callback is never called", async () => {
    const { client } = fakeClient();
    const confirm = vi.fn(async () => true);
    await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: { interactive: false, confirm },
    });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("answering no to the plan sends nothing and is not a failure", async () => {
    const { client, retainCalls } = fakeClient();
    const confirm = vi.fn(async () => false);
    const result = await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: { interactive: true, confirm },
    });
    expect(confirm).toHaveBeenCalledWith("Proceed?");
    expect(retainCalls).toEqual([]);
    expect(result).toMatchObject({ declined: true, attempted: 0, failed: 0 });
    expect(retainExitFailed({ ...result, retained: result.retainedIds.size })).toBe(false);
  });

  it("prints the do-not-close banner only after the plan is accepted", async () => {
    const { client } = fakeClient();
    let atQuestion = "";
    await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: {
        interactive: true,
        confirm: async () => {
          atQuestion = logs.join("\n");
          return true;
        },
      },
    });
    expect(atQuestion).toContain("Plan: retain 3 section(s)");
    expect(atQuestion).not.toContain("Do not close this terminal");
    expect(logs.join("\n")).toContain("Do not close this terminal");

    logs.length = 0;
    await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
    });
    const out = logs.join("\n");
    expect(out.indexOf("Plan: retain")).toBeLessThan(
      out.indexOf("Do not close this terminal"),
    );
  });

  it("a declined plan prints no do-not-close banner", async () => {
    const { client } = fakeClient();
    await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: { interactive: true, confirm: async () => false },
    });
    expect(logs.join("\n")).not.toContain("Do not close this terminal");
  });

  it("answering yes to the plan retains", async () => {
    const { client, retainCalls } = fakeClient();
    const result = await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: { interactive: true, confirm: async () => true },
    });
    expect(retainCalls).toEqual(["a#1", "a#2", "b#1"]);
    expect(result.retainedIds.size).toBe(3);
  });

  it("lists failures by section id and does not retry without a prompt", async () => {
    const { client, retainCalls } = fakeClient({ failTimes: { "a#2": 1 } });
    const result = await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: { interactive: false },
    });
    expect(retainCalls).toEqual(["a#1", "a#2", "b#1"]);
    expect(result.failedIds).toEqual(["a#2"]);
    expect(result.failed).toBe(1);
    expect(logs.join("\n")).toContain("failed: a#2 (boom a#2)");
    expect(retainExitFailed({ ...result, retained: result.retainedIds.size })).toBe(true);
  });

  it("retries only the failed sections when the operator says yes", async () => {
    const { client, retainCalls } = fakeClient({ failTimes: { "a#2": 1 } });
    const questions: string[] = [];
    const result = await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: {
        interactive: true,
        confirm: async (question) => {
          questions.push(question);
          return true;
        },
      },
    });
    expect(questions).toEqual(["Proceed?", "Retry the 1 failed section(s) now?"]);
    expect(retainCalls).toEqual(["a#1", "a#2", "b#1", "a#2"]);
    expect(result.failed).toBe(0);
    expect(result.retainedIds.size).toBe(3);
  });

  it("keeps the failure when the operator declines the retry", async () => {
    const { client, retainCalls } = fakeClient({ failTimes: { "a#2": 1 } });
    const result = await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: false,
      retryHint: "hint",
      decisions: {
        interactive: true,
        confirm: async (question) => question === "Proceed?",
      },
    });
    expect(retainCalls).toEqual(["a#1", "a#2", "b#1"]);
    expect(result.failedIds).toEqual(["a#2"]);
  });

  it("offers one more try for thin sections left after the automatic retries", async () => {
    const thinItems = [item("t#1", "t.md", LONG_CONTENT)];
    const asked = async (answer: boolean) => {
      const { client, deleteCalls } = fakeClient({ counts: { "t#1": 1 } });
      const questions: string[] = [];
      const result = await retainPreparedItems({
        client,
        bankId: "bank",
        items: thinItems,
        asyncRetain: false,
        retryHint: "hint",
        decisions: {
          interactive: true,
          confirm: async (question) => {
            questions.push(question);
            return question === "Proceed?" ? true : answer;
          },
        },
      });
      return { questions, deleteCalls, result };
    };

    const no = await asked(false);
    expect(no.questions).toEqual([
      "Proceed?",
      "1 thin section(s) are still stored as a single memory. Try them once more?",
    ]);
    expect(no.deleteCalls).toHaveLength(2); // the automatic retries only
    expect(no.result.thinDocuments.thin).toHaveLength(1);

    const yes = await asked(true);
    expect(yes.deleteCalls).toHaveLength(4); // two more retries
    expect(logs.join("\n")).toContain("gap(s) left");
  });

  it("never asks about thin sections without a TTY and reports the gap in the summary", async () => {
    const { client } = fakeClient({ counts: { "t#1": 1 } });
    const confirm = vi.fn(async () => true);
    await retainPreparedItems({
      client,
      bankId: "bank",
      items: [item("t#1", "t.md", LONG_CONTENT)],
      asyncRetain: false,
      retryHint: "hint",
      decisions: { interactive: false, confirm },
    });
    expect(confirm).not.toHaveBeenCalled();
    const out = logs.join("\n");
    expect(out).toContain("thin sections: 0 re-stored and healthy, 1 gap(s) left");
    expect(out).toContain("gap: t#1");
  });

  it("reports progress per section for --async stores", async () => {
    const { client } = fakeClient({ counts: { "a#1": 2, "a#2": 5, "b#1": 3 } });
    const result = await retainPreparedItems({
      client,
      bankId: "bank",
      items,
      asyncRetain: true,
      retryHint: "hint",
      now: clock(5_000),
    });
    const out = logs.join("\n");
    expect(out).toMatch(/\[1\/3\] 33%  done +a#1 \(2 memories, file took \d+s\)/);
    expect(out).toMatch(/\[3\/3\] 100%  done +b#1 \(3 memories, file took /);
    expect(out).toContain("memories created: 10");
    expect(result.failed).toBe(0);
    expect(errors).toEqual([]);
  });
});
