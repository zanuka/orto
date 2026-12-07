import { describe, expect, it } from "vitest";
import type { CandidateFact } from "../extractor/types.js";
import { fuseNeighborCandidates } from "./neighbors.js";

const fact: CandidateFact = {
  id: "orto:docs/adr/0008-postgres.md#decision",
  title: "ADR 0008: Use Postgres",
  content: "We use Postgres.",
  knowledgeKind: "decision",
  score: 10,
  provenance: { sourcePath: "docs/adr/0008-postgres.md", kind: "adr" },
  bankKind: { id: "adr", tags: ["knowledge:decision"] },
};

describe("fuseNeighborCandidates", () => {
  it("caps neighbors at topK and prefers same document family", () => {
    const fused = fuseNeighborCandidates({
      fact,
      topK: 2,
      recalled: [
        { id: "obs-other", text: "Unrelated claim.", documentId: "orto:docs/other.md#body" },
        {
          id: "obs-family",
          text: "Earlier Postgres note.",
          documentId: "orto:docs/adr/0008-postgres.md#context",
        },
        { id: "obs-path", text: "Same path older claim.", documentId: "orto:docs/adr/0008-postgres.md#old" },
      ],
    });
    expect(fused).toHaveLength(2);
    expect(fused.map((row) => row.id)).toEqual(["obs-family", "obs-path"]);
  });

  it("hard-caps at 8 even when topK is higher", () => {
    const recalled = Array.from({ length: 12 }, (_, index) => ({
      id: `obs-${index}`,
      text: `claim ${index}`,
    }));
    const fused = fuseNeighborCandidates({
      fact,
      topK: 20,
      recalled,
    });
    expect(fused).toHaveLength(8);
  });
});
