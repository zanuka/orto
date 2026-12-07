import { describe, expect, it } from "vitest";
import type { CandidateFact } from "../extractor/types.js";
import {
  classifyBorderline,
  sectionContentHash,
} from "./borderline.js";

function fact(input: Partial<CandidateFact> & Pick<CandidateFact, "id" | "title">): CandidateFact {
  return {
    id: input.id,
    title: input.title,
    content: input.content ?? "Durable project knowledge that should outlive a session.",
    knowledgeKind: input.knowledgeKind ?? "decision",
    score: input.score ?? 10,
    provenance: input.provenance ?? {
      sourcePath: "docs/adr/0001.md",
      kind: "adr",
    },
  };
}

describe("classifyBorderline", () => {
  it("code-keeps an allowlisted ADR kept by the heuristic", () => {
    const decision = classifyBorderline({
      fact: fact({
        id: "orto:docs/adr/0001.md#document",
        title: "ADR 0001: Keep the bank local",
      }),
      heuristicKept: true,
      borderlineOnly: true,
    });
    expect(decision.disposition).toBe("code-keep");
  });

  it("code-skips a hard-noise changelog already dropped by the heuristic", () => {
    const decision = classifyBorderline({
      fact: fact({
        id: "orto:README.md#changelog",
        title: "Changelog",
        content: "Release notes and badge wall mentioning architecture.",
        knowledgeKind: "other",
        score: 4,
        provenance: { sourcePath: "README.md", kind: "readme" },
      }),
      heuristicKept: false,
      borderlineOnly: true,
    });
    expect(decision.disposition).toBe("code-skip");
  });

  it("code-skips exact normalized-text duplicates", () => {
    const first = fact({
      id: "orto:docs/a.md#decision",
      title: "Decision",
      content: "We keep the bank local.",
    });
    const hash = sectionContentHash(first.content);
    const decision = classifyBorderline({
      fact: fact({
        id: "orto:docs/b.md#decision",
        title: "Decision",
        content: "We keep the bank local.",
      }),
      heuristicKept: true,
      borderlineOnly: true,
      seenContentHashes: new Set([hash]),
    });
    expect(decision.disposition).toBe("code-skip");
    expect(decision.reason).toMatch(/duplicate/i);
  });

  it("leaves uncertain middle as borderline", () => {
    const decision = classifyBorderline({
      fact: fact({
        id: "orto:docs/notes.md#context",
        title: "Context",
        content: "Some background for operators.",
        knowledgeKind: "overview",
        score: 4,
        provenance: { sourcePath: "docs/notes.md", kind: "docs" },
      }),
      heuristicKept: true,
      borderlineOnly: true,
    });
    expect(decision.disposition).toBe("borderline");
  });

  it("disables the prefilter when borderlineOnly is false", () => {
    const decision = classifyBorderline({
      fact: fact({
        id: "orto:docs/adr/0001.md#document",
        title: "ADR 0001: Keep the bank local",
      }),
      heuristicKept: true,
      borderlineOnly: false,
    });
    expect(decision.disposition).toBe("borderline");
  });
});
