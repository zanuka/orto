import { describe, expect, it } from "vitest";
import { createDefaultConfig } from "../config/schema.js";
import type { ExternalToolCaller } from "../external/index.js";
import {
  mergeExternalPrunePlan,
  scanExternalAllowlist,
} from "./external-prune.js";
import type { PrunePlan } from "./prune-plan.js";

const PAGE_ID = "abcd1234abcd1234abcd1234abcd1234";
const PAGE_URL = `https://www.notion.so/Architecture-${PAGE_ID}`;
const SNAPSHOT = "docs/external/architecture.md";

function emptyPlan(): PrunePlan {
  return {
    pathGone: [],
    sectionGone: [],
    pageGone: [],
    pageArchived: [],
    pageMoved: [],
    explicit: [],
    all: [],
  };
}

function configWithAllowlist() {
  const config = createDefaultConfig({ name: "fixture", root: "." });
  config.externalSources = {
    mcp: { notion: { serverName: "notion" } },
    allowlist: [
      {
        id: `ext:notion:${PAGE_ID}`,
        provider: "notion",
        url: PAGE_URL,
        mcp: "notion",
        snapshotPath: SNAPSHOT,
      },
    ],
  };
  return config;
}

function notionStatusCaller(
  status: "ok" | "gone" | "archived" | "moved" | "unreachable",
): ExternalToolCaller {
  return async () => {
    if (status === "unreachable") {
      throw new Error("ECONNREFUSED");
    }
    if (status === "ok") {
      return {
        markdown: "# Architecture\n\nBody.\n",
        metadata: {
          id: PAGE_ID,
          url: PAGE_URL,
          last_edited_time: "2026-12-06T21:00:00.000Z",
          title: "Architecture",
        },
      };
    }
    return {
      status,
      metadata: {
        id: PAGE_ID,
        url: PAGE_URL,
        last_edited_time: "2026-12-06T21:00:00.000Z",
        title: "Architecture",
      },
    };
  };
}

describe("scanExternalAllowlist", () => {
  it("warns and marks unreachable without treating it as gone", async () => {
    const scan = await scanExternalAllowlist({
      projectRoot: "/tmp",
      config: configWithAllowlist(),
      callTool: notionStatusCaller("unreachable"),
    });

    expect(scan.checks).toHaveLength(1);
    expect(scan.checks[0]?.status).toBe("unreachable");
    expect(scan.warnings[0]).toMatch(/not treated as gone/i);
  });

  it("records gone archived and moved statuses", async () => {
    const gone = await scanExternalAllowlist({
      projectRoot: "/tmp",
      config: configWithAllowlist(),
      callTool: notionStatusCaller("gone"),
    });
    expect(gone.checks[0]?.status).toBe("gone");
    expect(gone.warnings).toEqual([]);

    const archived = await scanExternalAllowlist({
      projectRoot: "/tmp",
      config: configWithAllowlist(),
      callTool: notionStatusCaller("archived"),
    });
    expect(archived.checks[0]?.status).toBe("archived");

    const moved = await scanExternalAllowlist({
      projectRoot: "/tmp",
      config: configWithAllowlist(),
      callTool: notionStatusCaller("moved"),
    });
    expect(moved.checks[0]?.status).toBe("moved");
  });
});

describe("mergeExternalPrunePlan", () => {
  it("groups bank docs for gone archived and moved pages", () => {
    const documentIds = [
      `orto:${SNAPSHOT}#goal`,
      `orto:${SNAPSHOT}`,
      "orto:docs/other.md#x",
    ];

    const gonePlan = mergeExternalPrunePlan({
      plan: {
        ...emptyPlan(),
        pathGone: [
          {
            documentId: `orto:${SNAPSHOT}#goal`,
            group: "path-gone",
            sourcePath: SNAPSHOT,
            reason: "source path no longer on disk",
          },
        ],
        all: [],
      },
      documentIds,
      checks: [
        {
          entry: configWithAllowlist().externalSources!.allowlist[0]!,
          status: "gone",
          reason: "page status gone",
          canonicalUrl: PAGE_URL,
        },
      ],
    });

    expect(gonePlan.pathGone).toEqual([]);
    expect(gonePlan.pageGone.map((c) => c.documentId).sort()).toEqual([
      `orto:${SNAPSHOT}`,
      `orto:${SNAPSHOT}#goal`,
    ]);
    expect(gonePlan.all.some((c) => c.documentId === "orto:docs/other.md#x")).toBe(
      false,
    );

    const archivedPlan = mergeExternalPrunePlan({
      plan: emptyPlan(),
      documentIds,
      checks: [
        {
          entry: configWithAllowlist().externalSources!.allowlist[0]!,
          status: "archived",
          reason: "page status archived",
          canonicalUrl: PAGE_URL,
        },
      ],
    });
    expect(archivedPlan.pageArchived).toHaveLength(2);

    const movedPlan = mergeExternalPrunePlan({
      plan: emptyPlan(),
      documentIds,
      checks: [
        {
          entry: configWithAllowlist().externalSources!.allowlist[0]!,
          status: "moved",
          reason: "page status moved",
          canonicalUrl: PAGE_URL,
        },
      ],
    });
    expect(movedPlan.pageMoved).toHaveLength(2);
  });

  it("does not create delete candidates for unreachable pages", () => {
    const plan = mergeExternalPrunePlan({
      plan: emptyPlan(),
      documentIds: [`orto:${SNAPSHOT}#goal`],
      checks: [
        {
          entry: configWithAllowlist().externalSources!.allowlist[0]!,
          status: "unreachable",
          reason: "down",
          canonicalUrl: PAGE_URL,
        },
      ],
    });
    expect(plan.all).toEqual([]);
  });
});
