import { describe, expect, it } from "vitest";
import { formatDocumentId, isRepoKeySlug } from "./document-id.js";

describe("formatDocumentId", () => {
  it("keeps default single-repo ids unchanged", () => {
    expect(
      formatDocumentId({
        relativePath: "README.md",
        sectionSlug: "architecture",
      }),
    ).toBe("orto:README.md#architecture");
    expect(
      formatDocumentId({
        relativePath: "docs/adr/0001.md",
        sectionSlug: "document",
      }),
    ).toBe("orto:docs/adr/0001.md#document");
  });

  it("qualifies ids with an explicit repo key", () => {
    expect(
      formatDocumentId({
        relativePath: "README.md",
        sectionSlug: "architecture",
        repoKey: "acme-api",
      }),
    ).toBe("orto:acme-api:README.md#architecture");
  });

  it("accepts valid repo key slugs only", () => {
    expect(isRepoKeySlug("acme-api")).toBe(true);
    expect(isRepoKeySlug("a")).toBe(true);
    expect(isRepoKeySlug("-bad")).toBe(false);
    expect(isRepoKeySlug("Bad_Case")).toBe(false);
  });
});
