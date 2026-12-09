import type {
  ExternalAllowlistEntry,
  ExternalProvider,
  OrtoConfig,
} from "../config/schema.js";
import {
  fetchExternalPage,
  type ExternalPageStatus,
  type ExternalToolCaller,
} from "../external/index.js";
import {
  parseDocumentId,
  type PruneCandidate,
  type PrunePlan,
} from "./prune-plan.js";

export type ExternalPruneGroup = "page-gone" | "page-archived" | "page-moved";

export interface ExternalPruneCheck {
  entry: ExternalAllowlistEntry;
  status: ExternalPageStatus;
  reason: string;
  canonicalUrl: string;
}

export interface ExternalPruneScan {
  checks: ExternalPruneCheck[];
  warnings: string[];
}

const PAGE_GROUP_BY_STATUS: Partial<
  Record<ExternalPageStatus, ExternalPruneGroup>
> = {
  gone: "page-gone",
  archived: "page-archived",
  moved: "page-moved",
};

function normalizeRelPath(path: string): string {
  return path.replace(/^\.\/+/, "").replace(/\\/g, "/");
}

function serverNameFor(
  config: OrtoConfig,
  provider: ExternalProvider,
): string | undefined {
  return config.externalSources?.mcp?.[provider]?.serverName;
}

export async function scanExternalAllowlist(input: {
  projectRoot: string;
  config: OrtoConfig;
  callTool?: ExternalToolCaller;
}): Promise<ExternalPruneScan> {
  const allowlist = input.config.externalSources?.allowlist ?? [];
  const checks: ExternalPruneCheck[] = [];
  const warnings: string[] = [];

  for (const entry of allowlist) {
    const serverName = serverNameFor(input.config, entry.provider);
    if (!serverName) {
      warnings.push(
        `External page ${entry.id} (${entry.url}): no MCP server configured for provider "${entry.provider}"; skipped (not treated as gone).`,
      );
      checks.push({
        entry,
        status: "unreachable",
        reason: `no MCP server for provider ${entry.provider}`,
        canonicalUrl: entry.url,
      });
      continue;
    }

    let page;
    try {
      page = await fetchExternalPage({
        projectRoot: input.projectRoot,
        provider: entry.provider,
        serverName,
        url: entry.url,
        ...(input.callTool !== undefined ? { callTool: input.callTool } : {}),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      warnings.push(
        `External page ${entry.id} (${entry.url}): unreachable (${message}); not treated as gone.`,
      );
      checks.push({
        entry,
        status: "unreachable",
        reason: message,
        canonicalUrl: entry.url,
      });
      continue;
    }

    if (page.status === "unreachable") {
      warnings.push(
        `External page ${entry.id} (${page.canonicalUrl}): unreachable; not treated as gone.`,
      );
    }

    checks.push({
      entry,
      status: page.status,
      reason:
        page.status === "ok"
          ? "page resolves"
          : page.status === "unreachable"
            ? "MCP read unreachable"
            : `page status ${page.status}`,
      canonicalUrl: page.canonicalUrl,
    });
  }

  return { checks, warnings };
}

export function mergeExternalPrunePlan(input: {
  plan: PrunePlan;
  documentIds: readonly string[];
  checks: readonly ExternalPruneCheck[];
}): PrunePlan {
  const pageGone: PruneCandidate[] = [...input.plan.pageGone];
  const pageArchived: PruneCandidate[] = [...input.plan.pageArchived];
  const pageMoved: PruneCandidate[] = [...input.plan.pageMoved];
  const pathGone = [...input.plan.pathGone];
  const sectionGone = [...input.plan.sectionGone];
  const explicit = [...input.plan.explicit];

  const claimed = new Set<string>();

  for (const check of input.checks) {
    const group = PAGE_GROUP_BY_STATUS[check.status];
    if (group === undefined) {
      continue;
    }
    const snapshotPath = normalizeRelPath(check.entry.snapshotPath);
    for (const documentId of input.documentIds) {
      const parsed = parseDocumentId(documentId);
      if (parsed.kind === "other") {
        continue;
      }
      if (normalizeRelPath(parsed.sourcePath) !== snapshotPath) {
        continue;
      }
      if (claimed.has(documentId)) {
        continue;
      }
      claimed.add(documentId);

      removeCandidate(pathGone, documentId);
      removeCandidate(sectionGone, documentId);
      removeCandidate(explicit, documentId);

      const candidate: PruneCandidate = {
        documentId,
        group,
        sourcePath: parsed.sourcePath,
        reason: `${check.reason} (${check.canonicalUrl})`,
        ...(parsed.kind === "section"
          ? { sectionSlug: parsed.sectionSlug }
          : {}),
      };
      if (group === "page-gone") {
        pageGone.push(candidate);
      } else if (group === "page-archived") {
        pageArchived.push(candidate);
      } else {
        pageMoved.push(candidate);
      }
    }
  }

  const all = [
    ...pathGone,
    ...sectionGone,
    ...pageGone,
    ...pageArchived,
    ...pageMoved,
    ...explicit,
  ];

  return {
    pathGone,
    sectionGone,
    pageGone,
    pageArchived,
    pageMoved,
    explicit,
    all,
  };
}

export function findAllowlistEntryForSourcePath(
  config: OrtoConfig,
  sourcePath: string,
): ExternalAllowlistEntry | undefined {
  const normalized = normalizeRelPath(sourcePath);
  return (config.externalSources?.allowlist ?? []).find(
    (entry) => normalizeRelPath(entry.snapshotPath) === normalized,
  );
}

function removeCandidate(
  bucket: PruneCandidate[],
  documentId: string,
): void {
  const index = bucket.findIndex((item) => item.documentId === documentId);
  if (index >= 0) {
    bucket.splice(index, 1);
  }
}
