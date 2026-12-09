import { describe, expect, it } from "vitest";
import { detectExternalProvider, externalAllowlistId } from "./detect.js";
import { mapConfluenceContentPayload } from "./confluence.js";
import { mapGoogleDocsPayload } from "./gdocs.js";
import { extractNotionPageId, mapNotionFetchPayload } from "./notion.js";

describe("provider detection", () => {
  it("detects notion, confluence, and gdocs hosts", () => {
    expect(
      detectExternalProvider("https://www.notion.so/Architecture-abcd1234abcd1234abcd1234abcd1234"),
    ).toBe("notion");
    expect(
      detectExternalProvider(
        "https://acme.atlassian.net/wiki/spaces/ENG/pages/12345/Architecture",
      ),
    ).toBe("confluence");
    expect(
      detectExternalProvider(
        "https://docs.google.com/document/d/abcDEF123/edit",
      ),
    ).toBe("gdocs");
  });

  it("builds allowlist ids", () => {
    expect(externalAllowlistId("notion", "abcd")).toBe("ext:notion:abcd");
  });
});

describe("notion adapter", () => {
  it("maps notion-fetch markdown and last_edited_time", () => {
    const pageId = "abcd1234abcd1234abcd1234abcd1234";
    const url = `https://www.notion.so/Architecture-${pageId}`;
    expect(extractNotionPageId(url)).toBe(pageId);

    const mapped = mapNotionFetchPayload(
      {
        markdown: "# Architecture\n\nPrefer durable knowledge.\n",
        metadata: {
          id: pageId,
          url,
          last_edited_time: "2026-12-06T21:00:00.000Z",
          visibility: "workspace",
          title: "Architecture",
        },
      },
      url,
    );

    expect(mapped.status).toBe("ok");
    expect(mapped.revision).toBe("2026-12-06T21:00:00.000Z");
    expect(mapped.stablePageId).toBe(pageId);
    expect(mapped.audienceHint).toBe("workspace");
    expect(mapped.bodyMarkdown).toContain("Prefer durable knowledge");
  });
});

describe("confluence adapter", () => {
  it("maps content version as opaque revision", () => {
    const url =
      "https://acme.atlassian.net/wiki/spaces/ENG/pages/42/Architecture";
    const mapped = mapConfluenceContentPayload(
      {
        id: "42",
        url,
        title: "Architecture",
        version: { number: 7 },
        markdown: "## Decision\n\nUse MCP clients only.\n",
      },
      url,
    );
    expect(mapped.status).toBe("ok");
    expect(mapped.revision).toBe("7");
    expect(mapped.stablePageId).toBe("42");
  });
});

describe("gdocs adapter", () => {
  it("converts Docs structure to markdown and prefers revisionId", () => {
    const url = "https://docs.google.com/document/d/doc123/edit";
    const mapped = mapGoogleDocsPayload(
      {
        documentId: "doc123",
        title: "Architecture",
        revisionId: "rev-9",
        body: {
          content: [
            {
              paragraph: {
                elements: [{ textRun: { content: "Local-first wins.\n" } }],
              },
            },
          ],
        },
      },
      url,
    );
    expect(mapped.status).toBe("ok");
    expect(mapped.revision).toBe("rev-9");
    expect(mapped.stablePageId).toBe("doc123");
    expect(mapped.bodyMarkdown).toContain("# Architecture");
    expect(mapped.bodyMarkdown).toContain("Local-first wins.");
  });
});
