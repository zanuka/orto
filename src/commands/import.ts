import { dirname, join } from "node:path";
import {
  buildAudienceComparison,
  formatAudienceGateLines,
  normalizeExternalAudienceHint,
  refuseNarrowerAudience,
  resolveBankAudience,
  type AudienceComparison,
  type BankAudience,
} from "../config/audience.js";
import { loadConfig, loadShareConfig, saveConfig } from "../config/load.js";
import type {
  ExternalAllowlistEntry,
  ExternalProvider,
  OrtoConfig,
} from "../config/schema.js";
import { EXTERNAL_PROVIDERS } from "../config/schema.js";
import {
  externalAllowlistId,
  fetchExternalPage,
  requireExternalProvider,
  type ExternalPageRead,
  type ExternalToolCaller,
} from "../external/index.js";
import { hashContent } from "../extractor/hash.js";
import { detectProjectRoot } from "../project/detect-root.js";
import { assertNoInlineSecrets } from "../scanner/content-secrets.js";
import { checkStoreDeny } from "../scanner/store-policy.js";
import {
  createEmptyExternalRevisions,
  loadExternalRevisions,
  saveExternalRevisions,
  upsertExternalRevision,
} from "../seeder/external-revisions.js";
import { OrtoError } from "../utils/errors.js";
import { ensureDir, writeTextFile } from "../utils/fs.js";

export interface ImportOptions {
  urlOrId: string;
  to?: string;
  provider?: ExternalProvider;
  add?: boolean;
  force?: boolean;
  dryRun?: boolean;
  allowNarrowerAudience?: boolean;
  cwd?: string;
  callTool?: ExternalToolCaller;
  now?: () => Date;
}
export type ImportOutcome =
  | "written"
  | "dry-run"
  | "unchanged"
  | "would-add";

export interface ImportResult {
  outcome: ImportOutcome;
  projectRoot: string;
  allowlistId: string;
  provider: ExternalProvider;
  url: string;
  snapshotPath: string;
  frontmatter: {
    source_url: string;
    source_revision: string;
    imported_at: string;
    source_audience: BankAudience | "unknown";
  };
  audience: AudienceComparison;
  addedToAllowlist: boolean;
  audienceReview: boolean;
  markdownPreview?: string;
}

function isProvider(value: string): value is ExternalProvider {
  return (EXTERNAL_PROVIDERS as readonly string[]).includes(value);
}

function findAllowlistEntry(
  config: OrtoConfig,
  urlOrId: string,
): ExternalAllowlistEntry | undefined {
  const allowlist = config.externalSources?.allowlist ?? [];
  return allowlist.find(
    (entry) => entry.id === urlOrId || entry.url === urlOrId,
  );
}

function resolveServerName(
  config: OrtoConfig,
  provider: ExternalProvider,
): string {
  const serverName = config.externalSources?.mcp?.[provider]?.serverName;
  if (!serverName) {
    throw new OrtoError(
      `No MCP server configured for provider "${provider}".`,
      `Set externalSources.mcp.${provider}.serverName in .orto/config.json to a harness MCP server name.`,
    );
  }
  return serverName;
}

function validateSnapshotPath(
  projectRoot: string,
  snapshotPath: string,
): string {
  const normalized = snapshotPath.split(/[/\\]/).join("/");
  const deny = checkStoreDeny(normalized, projectRoot);
  if (deny.denied) {
    throw new OrtoError(
      `Refusing snapshot path ${normalized}: ${deny.reason}.`,
      "Choose a repo-relative markdown path outside secrets/credentials trees.",
    );
  }
  return normalized;
}

function buildSnapshotMarkdown(input: {
  page: ExternalPageRead;
  importedAt: string;
  sourceAudience: BankAudience | "unknown";
}): string {
  const body = input.page.bodyMarkdown.replace(/^\uFEFF?/, "").trimEnd();
  return [
    "---",
    `source_url: ${JSON.stringify(input.page.canonicalUrl)}`,
    `source_revision: ${JSON.stringify(input.page.revision)}`,
    `imported_at: ${JSON.stringify(input.importedAt)}`,
    `source_audience: ${JSON.stringify(input.sourceAudience)}`,
    "---",
    "",
    body,
    "",
  ].join("\n");
}

function statusFailureMessage(page: ExternalPageRead): OrtoError {
  switch (page.status) {
    case "gone":
      return new OrtoError(
        `External page is gone: ${page.canonicalUrl}`,
        "Remove it from externalSources.allowlist or restore the page, then retry.",
      );
    case "archived":
      return new OrtoError(
        `External page is archived: ${page.canonicalUrl}`,
        "Unarchive the page or remove it from externalSources.allowlist.",
      );
    case "moved":
      return new OrtoError(
        `External page moved: ${page.canonicalUrl}`,
        "Update the allowlist url to the new location, then retry.",
      );
    case "unreachable":
      return new OrtoError(
        `External page is unreachable: ${page.canonicalUrl}`,
        "Check MCP server auth/network. Unreachable is never treated as gone.",
      );
    default:
      return new OrtoError(
        `External page status is not ok: ${page.status}`,
        "Fix the source page and retry.",
      );
  }
}

export async function runImport(
  options: ImportOptions,
): Promise<ImportResult> {
  const cwd = options.cwd ?? process.cwd();
  const projectRoot = await detectProjectRoot(cwd);
  const config = await loadConfig(projectRoot);
  const share = await loadShareConfig(projectRoot);
  const dryRun = options.dryRun ?? false;
  const allowNarrowerAudience = options.allowNarrowerAudience ?? false;
  const now = options.now?.() ?? new Date();
  const importedAt = now.toISOString();
  const bankAudience = resolveBankAudience({
    ...(config.audience !== undefined
      ? { audience: config.audience }
      : share?.audience !== undefined
        ? { audience: share.audience }
        : {}),
    profile:
      share?.profile ?? config.deploymentProfile ?? "local",
  });

  let entry = findAllowlistEntry(config, options.urlOrId);
  let addedToAllowlist = false;
  let workingConfig = config;

  if (!entry) {
    if (!options.add) {
      throw new OrtoError(
        `No externalSources.allowlist entry matches "${options.urlOrId}".`,
        "Re-run with --add --to <path> to adopt explicitly, or edit .orto/config.json.",
      );
    }
    if (!options.to) {
      throw new OrtoError(
        "--to is required when using --add.",
        "Example: orto import <url> --add --to docs/external/page.md",
      );
    }
    const looksLikeUrl = /^https?:\/\//i.test(options.urlOrId);
    if (!looksLikeUrl) {
      throw new OrtoError(
        "--add requires a page URL, not an allowlist id.",
        "Pass the canonical page URL with --add --to <path>.",
      );
    }
    const provider = requireExternalProvider({
      url: options.urlOrId,
      ...(options.provider !== undefined ? { provider: options.provider } : {}),
    });
    const snapshotPath = validateSnapshotPath(projectRoot, options.to);
    resolveServerName(config, provider);

    const provisionalId = externalAllowlistId(provider, "pending");
    entry = {
      id: provisionalId,
      provider,
      url: options.urlOrId,
      mcp: provider,
      snapshotPath,
    };
    addedToAllowlist = true;
  } else if (options.provider && options.provider !== entry.provider) {
    throw new OrtoError(
      `Allowlist entry ${entry.id} is provider "${entry.provider}", not "${options.provider}".`,
      "Omit --provider or fix the allowlist entry.",
    );
  }

  const provider = entry.provider;
  const serverName = resolveServerName(workingConfig, provider);
  const snapshotPath = validateSnapshotPath(
    projectRoot,
    options.to ?? entry.snapshotPath,
  );

  const page = await fetchExternalPage({
    projectRoot,
    provider,
    serverName,
    url: entry.url,
    ...(options.callTool !== undefined ? { callTool: options.callTool } : {}),
  });

  if (page.status !== "ok") {
    throw statusFailureMessage(page);
  }

  const allowlistId = externalAllowlistId(provider, page.stablePageId);
  entry = {
    ...entry,
    id: allowlistId,
    url: page.canonicalUrl,
    snapshotPath,
  };

  const revisions =
    (await loadExternalRevisions(projectRoot)) ??
    createEmptyExternalRevisions();
  const prior = revisions.external[allowlistId];
  const sourceAudience = normalizeExternalAudienceHint(page.audienceHint);
  const audience = buildAudienceComparison({
    sourceLabel: page.canonicalUrl,
    sourceAudience,
    bankAudience,
  });

  if (
    audience.verdict === "narrower" &&
    !allowNarrowerAudience &&
    !dryRun
  ) {
    refuseNarrowerAudience(audience);
  }

  if (
    !options.force &&
    prior !== undefined &&
    prior.revision === page.revision
  ) {
    return {
      outcome: "unchanged",
      projectRoot,
      allowlistId,
      provider,
      url: page.canonicalUrl,
      snapshotPath,
      frontmatter: {
        source_url: page.canonicalUrl,
        source_revision: page.revision,
        imported_at: prior.fetchedAt,
        source_audience: sourceAudience,
      },
      audience,
      addedToAllowlist: false,
      audienceReview: audience.verdict === "unknown",
    };
  }

  assertNoInlineSecrets(page.canonicalUrl, page.bodyMarkdown);

  const markdown = buildSnapshotMarkdown({
    page,
    importedAt,
    sourceAudience,
  });
  const frontmatter = {
    source_url: page.canonicalUrl,
    source_revision: page.revision,
    imported_at: importedAt,
    source_audience: sourceAudience,
  };
  const audienceReview = audience.verdict === "unknown";

  if (dryRun) {
    return {
      outcome: addedToAllowlist ? "would-add" : "dry-run",
      projectRoot,
      allowlistId,
      provider,
      url: page.canonicalUrl,
      snapshotPath,
      frontmatter,
      audience,
      addedToAllowlist,
      audienceReview,
      markdownPreview: markdown,
    };
  }

  if (addedToAllowlist) {
    const existing = workingConfig.externalSources ?? { mcp: {}, allowlist: [] };
    const allowlist = [
      ...existing.allowlist.filter((item) => item.id !== allowlistId),
      entry,
    ];
    workingConfig = {
      ...workingConfig,
      externalSources: {
        ...existing,
        allowlist,
      },
    };
    await saveConfig(projectRoot, workingConfig, false);
  } else if (snapshotPath !== findAllowlistEntry(workingConfig, allowlistId)?.snapshotPath) {
    const existing = workingConfig.externalSources ?? { mcp: {}, allowlist: [] };
    workingConfig = {
      ...workingConfig,
      externalSources: {
        ...existing,
        allowlist: existing.allowlist.map((item) =>
          item.id === allowlistId || item.url === entry.url
            ? { ...item, snapshotPath, url: page.canonicalUrl, id: allowlistId }
            : item,
        ),
      },
    };
    await saveConfig(projectRoot, workingConfig, false);
  }

  const absolutePath = join(projectRoot, snapshotPath);
  await ensureDir(dirname(absolutePath));
  await writeTextFile(absolutePath, markdown, false);

  const next = upsertExternalRevision(revisions, allowlistId, {
    revision: page.revision,
    contentHash: hashContent(page.bodyMarkdown),
    fetchedAt: importedAt,
    canonicalUrl: page.canonicalUrl,
  });
  await saveExternalRevisions(projectRoot, next);

  return {
    outcome: "written",
    projectRoot,
    allowlistId,
    provider,
    url: page.canonicalUrl,
    snapshotPath,
    frontmatter,
    audience,
    addedToAllowlist,
    audienceReview,
  };
}

export function printImportResult(result: ImportResult): void {
  const prefix =
    result.outcome === "dry-run" || result.outcome === "would-add"
      ? "[dry-run] "
      : "";

  for (const line of formatAudienceGateLines({
    comparisons: [result.audience],
    dryRun:
      result.outcome === "dry-run" || result.outcome === "would-add",
  })) {
    console.log(line);
  }

  if (result.outcome === "unchanged") {
    console.log(
      `Unchanged revision ${result.frontmatter.source_revision} for ${result.allowlistId}; no file write.`,
    );
    return;
  }

  if (result.addedToAllowlist) {
    console.log(
      `${prefix}${result.outcome === "would-add" ? "Would add" : "Added"} ${result.allowlistId} to externalSources.allowlist.`,
    );
  }

  console.log(`${prefix}Target: ${result.snapshotPath}`);
  console.log(`${prefix}source_url: ${result.frontmatter.source_url}`);
  console.log(
    `${prefix}source_revision: ${result.frontmatter.source_revision}`,
  );
  console.log(`${prefix}imported_at: ${result.frontmatter.imported_at}`);
  console.log(
    `${prefix}source_audience: ${result.frontmatter.source_audience}`,
  );

  if (result.audienceReview) {
    console.log(
      `${prefix}Audience unknown: snapshot may be written for review, but seed/store will not auto-retain it.`,
    );
  }

  if (result.outcome === "written") {
    console.log(
      `Next: review the snapshot, then \`orto store --add-files ${result.snapshotPath}\` (or include it in store.allowlist) before retain.`,
    );
  }
}

export function parseImportProvider(
  value: string | undefined,
): ExternalProvider | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isProvider(value)) {
    throw new OrtoError(
      `Unknown provider "${value}".`,
      "Use notion, confluence, or gdocs.",
    );
  }
  return value;
}
