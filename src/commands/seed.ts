import {
  formatAudienceGateLines,
  type RepoVisibility,
} from "../config/audience.js";
import { loadConfig, loadShareConfig } from "../config/load.js";
import {
  assertApiKeyForConnection,
  resolveProjectConnection,
} from "../config/connection.js";
import { bankTemplatePath } from "../config/paths.js";
import {
  repoKeyForExtraction,
  resolveDocumentIdMode,
} from "../config/document-ids.js";
import {
  resolveProjectBankAudience,
  resolveRepoVisibilityForAudience,
} from "../config/resolve-audience.js";
import {
  applyRelevanceRows,
  assertRetainBudget,
  containsInlineSecret,
  createJudge,
  formatBudgetLines,
  formatCitationLines,
  formatRelevanceLines,
  formatSecretSkipWarning,
  judgeSectionCitation,
  judgeSeedRelevance,
  keptCitationText,
  observationRecallQuery,
  rankByPriority,
  recalledToOverlaps,
  resolveJudgeDecisions,
  resolvePriorityWeights,
  type Judge,
  type PrioritySignals,
  type RelevanceReport,
  type RelevanceRow,
  type ResolvedJudge,
} from "../judge/index.js";
import type { CandidateFact } from "../extractor/types.js";
import { detectProjectRoot } from "../project/detect-root.js";
import {
  formatPercent,
  HindsightClient,
  resolveHindsightApiKey,
  type RecalledObservation,
  type RetainItem,
} from "../providers/hindsight/client.js";
import {
  emptyThinDocumentReport,
  printThinDocumentReport,
  repairThinDocuments,
  type ThinDocumentReport,
} from "../providers/hindsight/thin-documents.js";
import {
  collectOperationIds,
  pollOperationUntilDone,
  refreshDeclaredMentalModels,
} from "../providers/hindsight/operations.js";
import type { HindsightBankTemplate } from "../providers/hindsight/types.js";
import {
  createEmptyManifest,
  loadSeedManifest,
  saveSeedManifest,
} from "../seeder/manifest.js";
import {
  formatBankRouteMapLines,
  normalizeBankRouteRules,
} from "../seeder/bank-route-map.js";
import {
  nextManifest,
  prepareSeed,
  toRetainItems,
  type PreparedSeed,
} from "../seeder/prepare.js";
import { clearTombstonesForIds } from "../seeder/tombstones.js";
import {
  buildRetainPlan,
  estimateRemainingSeconds,
  formatRetainPlanLines,
  formatRetainSummaryLines,
  formatSectionProgressLine,
} from "../providers/hindsight/retain-report.js";
import { formatError, isAuthError } from "../utils/errors.js";
import { isInteractiveSession, promptYesNo } from "../utils/prompt.js";
import { pathExists, readJsonFile } from "../utils/fs.js";

export interface SeedOptions {
  cwd?: string;
  dryRun?: boolean;
  force?: boolean;
  hindsightUrl?: string;
  apiKey?: string;
  async?: boolean;
  /** Skip every yes/no prompt (plan confirmation, retries). */
  yes?: boolean;
  /** Override TTY detection (tests). */
  interactive?: boolean;
  /** Override the yes/no prompt (tests). */
  confirm?: (question: string) => Promise<boolean>;
  refreshMentalModels?: boolean;
  allowNarrowerAudience?: boolean;
  repoVisibility?: RepoVisibility;
  judge?: string;
  confidence?: number;
  strict?: boolean;
  budget?: number;
  noJudgeType?: boolean;
  noJudgeLink?: boolean;
  resolvedJudge?: ResolvedJudge;
  client?: HindsightClient;
  recallObservations?: (
    bankId: string,
    query: string,
  ) => Promise<readonly RecalledObservation[]>;
  extractFacts?: (fact: CandidateFact) => Promise<readonly string[]>;
}

export interface SeedResult {
  prepared: PreparedSeed;
  baseUrl: string;
  dryRun: boolean;
  retained: number;
  async: boolean;
  failed: number;
  /** Sections handed to the retain loop (0 when nothing ran or declined). */
  attempted: number;
  /** The operator declined the plan confirmation. */
  declined: boolean;
  relevance?: RelevanceReport;
}

export async function runSeed(options: SeedOptions = {}): Promise<SeedResult> {
  const cwd = options.cwd ?? process.cwd();
  const dryRun = options.dryRun ?? false;
  const force = options.force ?? false;
  const asyncRetain = options.async ?? false;
  const refreshMentalModels = options.refreshMentalModels ?? false;

  const resolved =
    options.resolvedJudge ??
    createJudge({
      ...(options.judge !== undefined ? { judge: options.judge } : {}),
      ...(options.confidence !== undefined
        ? { confidence: options.confidence }
        : {}),
      ...(options.strict !== undefined ? { strict: options.strict } : {}),
    });

  if (options.budget !== undefined) {
    assertRetainBudget(options.budget, resolved.judgeId);
  }

  const projectRoot = await detectProjectRoot(cwd);
  const config = await loadConfig(projectRoot);
  const share = await loadShareConfig(projectRoot);
  const connection = resolveProjectConnection({
    config,
    share,
    ...(options.hindsightUrl !== undefined
      ? { cliUrl: options.hindsightUrl }
      : {}),
  });
  const baseUrl = connection.baseUrl;
  const apiKey = resolveHindsightApiKey({
    ...(options.apiKey !== undefined ? { cliKey: options.apiKey } : {}),
  });

  if (!dryRun) {
    assertApiKeyForConnection({ connection, ...(apiKey ? { apiKey } : {}) });
  }

  if (!dryRun && !apiKey && !connection.requiresApiKey) {
    console.log(
      "Warning: no API key resolved (ORTO_HINDSIGHT_API_KEY / HINDSIGHT_API_KEY / --api-key).",
    );
    console.log(
      "If your Hindsight server requires auth, retain will fail with 401.",
    );
    console.log("");
  }
  const bankAudience = await resolveProjectBankAudience({
    projectRoot,
    config,
  });
  const repoVisibility = await resolveRepoVisibilityForAudience({
    projectRoot,
    ...(options.repoVisibility !== undefined
      ? { override: options.repoVisibility }
      : {}),
  });
  const documentIdMode = resolveDocumentIdMode(config);
  const repoKey = repoKeyForExtraction(documentIdMode);
  let prepared = await prepareSeed({
    projectRoot,
    bankId: config.bankId,
    force,
    bankAudience,
    allowNarrowerAudience: options.allowNarrowerAudience ?? false,
    repoVisibility,
    ...(repoKey !== undefined ? { repoKey } : {}),
    ...(config.bankRoutes !== undefined
      ? { bankRoutes: normalizeBankRouteRules(config.bankRoutes) }
      : {}),
    ...(config.scanner !== undefined ? { scanner: config.scanner } : {}),
  });
  for (const path of prepared.secretSkipPaths) {
    console.error(formatSecretSkipWarning(path));
  }
  for (const path of prepared.audienceReviewPaths) {
    console.error(
      `Warning: skipped ${path}: source audience unknown; kept in review and not auto-retained.`,
    );
  }
  for (const path of prepared.audienceNarrowerPaths) {
    console.error(
      `Warning: skipped ${path}: source audience is narrower than bank audience "${bankAudience}". Pass --allow-narrower-audience to override.`,
    );
  }
  for (const fact of prepared.routedAwayFacts) {
    console.error(
      `Warning: skipped ${fact.id}: routed to bank "${fact.route?.bankId ?? "?"}" (${fact.route?.reason ?? "map"}); not retained into "${config.bankId}".`,
    );
  }

  let relevance: RelevanceReport | undefined;
  let budgetFactIds: Set<string> | undefined;
  let recalledObservations = false;
  let citationPreviewed = false;
  const heuristicSkips = prepared.sources
    .filter((source) => !source.unchanged)
    .flatMap((source) => source.heuristicSkips);
  if (
    resolved.judgeId === "jev" &&
    (prepared.factsToRetain.length > 0 || heuristicSkips.length > 0)
  ) {
    const mission = await loadRetainMission(projectRoot);
    const recall = resolveObservationRecall({
      options,
      baseUrl,
      apiKey,
    });
    let recallDisabled = false;
    const overlapsFor =
      recall === undefined
        ? undefined
        : async (fact: CandidateFact) => {
            if (recallDisabled) {
              return [];
            }
            if (
              containsInlineSecret(fact.content) ||
              containsInlineSecret(fact.title) ||
              containsInlineSecret(fact.provenance.sourcePath)
            ) {
              return [];
            }
            const query = observationRecallQuery(fact);
            if (query === "") {
              return [];
            }
            try {
              const results = await recall(config.bankId, query);
              const overlaps = recalledToOverlaps(results);
              if (overlaps.length > 0) {
                recalledObservations = true;
              }
              return overlaps;
            } catch {
              recallDisabled = true;
              console.log(
                "Warning: overlapping observations were not loaded, so the contradiction check was skipped.",
              );
              console.log(
                "If this is the first seed, the bank may not exist yet. Retain still proceeds.",
              );
              return [];
            }
          };
    const previousManifest =
      (await loadSeedManifest(projectRoot)) ?? undefined;
    const retainedFactIds = new Set(
      Object.values(previousManifest?.sources ?? {}).flatMap(
        (source) => source.factIds,
      ),
    );
    const decisions = resolveJudgeDecisions({
      ...(config.judge !== undefined ? { judge: config.judge } : {}),
      confidence: resolved.confidence,
      borderlineOnlyDefault: true,
    });
    const judged = await judgeSeedRelevance({
      facts: prepared.factsToRetain,
      heuristicSkips,
      judge: resolved.judge,
      confidence: resolved.confidence,
      decisions,
      ...(mission !== undefined ? { mission } : {}),
      ...(overlapsFor !== undefined ? { overlapsFor } : {}),
      ...(options.budget !== undefined ? { includePriority: true } : {}),
      ...(options.noJudgeType === true ? { noJudgeType: true } : {}),
      ...(options.noJudgeLink === true ? { noJudgeLink: true } : {}),
      ...(retainedFactIds.size > 0 ? { retainedFactIds } : {}),
    });
    const rows = judged.rows;
    const applied = applyRelevanceRows(prepared, rows);
    prepared = applied.prepared;
    relevance = {
      confidence: resolved.confidence,
      rows,
      settleEmptyPaths: applied.settleEmptyPaths,
      reopenPaths: applied.reopenPaths,
      metrics: judged.metrics,
      ...(mission !== undefined ? { mission } : {}),
    };
    for (const line of formatRelevanceLines({
      rows,
      confidence: resolved.confidence,
      dryRun,
      metrics: judged.metrics,
      ...(mission !== undefined ? { mission } : {}),
    })) {
      console.log(line);
    }
    for (const row of rows) {
      if (row.warnSecret === true) {
        console.error(formatSecretSkipWarning(row.fact.provenance.sourcePath));
      }
    }
    if (prepared.factsToRetain.length > 0) {
      const extract = resolveFactExtract({
        options,
        baseUrl,
        apiKey,
        bankId: config.bankId,
      });
      if (extract !== undefined) {
        const cited = await applyCitationGate({
          prepared,
          extract,
          judge: resolved.judge,
          confidence: resolved.confidence,
          dryRun,
        });
        prepared = cited.prepared;
        citationPreviewed = cited.previewed;
        if (relevance !== undefined) {
          relevance.settleEmptyPaths.push(...cited.settleEmptyPaths);
          relevance.reopenPaths.push(...cited.reopenPaths);
        }
        for (const line of cited.lines) {
          console.log(line);
        }
      }
    }
    console.log("");
  }

  if (options.budget !== undefined) {
    const weights = resolvePriorityWeights(config.judge?.priorityWeights);
    const rows = relevance?.rows ?? [];
    const ranked = rankByPriority(
      prepared.factsToRetain,
      (fact) => prioritySignalsFor(fact, rows),
      (fact) => ({ path: fact.provenance.sourcePath, id: fact.id }),
      weights,
    );
    prepared = {
      ...prepared,
      factsToRetain: ranked.slice(0, options.budget).map((row) => row.item),
    };
    budgetFactIds = new Set(ranked.map((row) => row.item.id));
    for (const line of formatBudgetLines({
      ranked: ranked.map((row) => ({
        id: row.item.id,
        priority: row.priority,
        signals: row.signals,
      })),
      budget: options.budget,
      weights,
      dryRun,
    })) {
      console.log(line);
    }
    console.log("");
  }

  printSeedPlan({
    prepared,
    baseUrl,
    dryRun,
    asyncRetain,
  });

  if (dryRun) {
    if (recalledObservations) {
      console.log(
        "Overlapping observations were recalled (read-only). Nothing was written.",
      );
    }
    if (citationPreviewed) {
      console.log(
        "Extracted facts were previewed (read-only). Nothing was written.",
      );
    }
    console.log(
      "No memories were retained. Re-run without --dry-run to call Hindsight.",
    );
    if (refreshMentalModels) {
      console.log("");
      console.log(
        "[dry-run] --refresh-mental-models: would refresh declared models after retain.",
      );
      console.log(
        "Models with refresh_after_consolidation may also queue after Hindsight consolidates; this flag waits for retain then refreshes explicitly.",
      );
    }
    return {
      prepared,
      baseUrl,
      dryRun: true,
      retained: 0,
      async: asyncRetain,
      failed: 0,
      attempted: 0,
      declined: false,
      ...(relevance !== undefined ? { relevance } : {}),
    };
  }

  const client =
    options.client ??
    new HindsightClient({
      baseUrl,
      ...(apiKey !== undefined ? { apiKey } : {}),
    });

  let retainedIds = new Set<string>();
  let failed = 0;
  let attempted = 0;
  let declined = false;

  if (prepared.factsToRetain.length === 0) {
    console.log("Nothing was sent to Hindsight.");
  } else {
    const retainResult = await retainPreparedItems({
      client,
      bankId: config.bankId,
      items: toRetainItems(prepared.factsToRetain),
      asyncRetain,
      retryHint: "ORTO_HINDSIGHT_API_KEY='your-key' pnpm orto seed",
      decisions: retainDecisions(options),
    });
    retainedIds = retainResult.retainedIds;
    failed = retainResult.failed;
    attempted = retainResult.attempted;
    declined = retainResult.declined;

    console.log("");
    if (declined) {
      console.log("Nothing was retained (plan declined).");
    } else if (retainedIds.size > 0) {
      console.log(
        `Retained ${retainedIds.size} item(s)${asyncRetain ? " (async)" : ""}${failed > 0 ? `, ${failed} failed` : ""}.`,
      );
    } else {
      console.log("Nothing was successfully retained.");
    }
  }

  if (!declined && shouldPersistSeedManifest(retainedIds, relevance)) {
    await persistSeedManifest({
      projectRoot,
      bankId: config.bankId,
      prepared,
      retainedIds,
      ...(relevance !== undefined ? { relevance } : {}),
      ...(budgetFactIds !== undefined ? { budgetFactIds } : {}),
    });
    if (retainedIds.size > 0) {
      console.log(
        "Incremental state saved under .orto/local/seed-manifest.json",
      );
      console.log(
        "Hindsight may still run consolidation in the background. It is safe to close the terminal after retain finishes.",
      );
    }
    if (
      retainedIds.size === 0 &&
      relevance !== undefined &&
      relevance.settleEmptyPaths.length > 0
    ) {
      console.log(
        "Recorded Jev skip(s) in .orto/local/seed-manifest.json so unchanged files are not judged again.",
      );
    }
    if (relevance !== undefined && relevance.reopenPaths.length > 0) {
      console.log(
        "Left low-confidence candidates out of the seed manifest so the next seed judges them again.",
      );
    }
  }

  if (refreshMentalModels) {
    await runPostSeedMentalModelRefresh({
      client,
      projectRoot,
      bankId: config.bankId,
    });
  }

  return {
    prepared,
    baseUrl,
    dryRun: false,
    retained: retainedIds.size,
    async: asyncRetain,
    failed,
    attempted,
    declined,
    ...(relevance !== undefined ? { relevance } : {}),
  };
}

/**
 * Yes/no prompts run only in a real terminal (stdin and stdout TTYs) and never
 * with `--yes`; CI, pipes, and tests never block on stdin.
 */
export function retainDecisions(options: {
  yes?: boolean;
  interactive?: boolean;
  confirm?: (question: string) => Promise<boolean>;
}): RetainDecisions {
  const interactive =
    options.yes !== true && (options.interactive ?? isInteractiveSession());
  return {
    interactive,
    ...(options.confirm !== undefined ? { confirm: options.confirm } : {}),
  };
}

async function loadRetainMission(
  projectRoot: string,
): Promise<string | undefined> {
  const templatePath = bankTemplatePath(projectRoot);
  if (!(await pathExists(templatePath))) {
    return undefined;
  }
  const template = await readJsonFile<HindsightBankTemplate>(templatePath);
  const mission = template.bank?.retain_mission?.trim();
  return mission ? mission : undefined;
}

function shouldPersistSeedManifest(
  retainedIds: Set<string>,
  relevance: RelevanceReport | undefined,
): boolean {
  if (retainedIds.size > 0) {
    return true;
  }
  if (relevance === undefined) {
    return false;
  }
  return (
    relevance.settleEmptyPaths.length > 0 || relevance.reopenPaths.length > 0
  );
}

function prioritySignalsFor(
  fact: CandidateFact,
  rows: readonly RelevanceRow[],
): PrioritySignals {
  const row = rows.find((item) => item.fact.id === fact.id);
  if (row === undefined) {
    return {};
  }
  return {
    ...(row.durability !== undefined ? { durability: row.durability.score } : {}),
    ...(row.centrality !== undefined ? { centrality: row.centrality.score } : {}),
    ...(row.supersedesExisting !== undefined
      ? { supersedesExisting: row.supersedesExisting }
      : {}),
    ...(row.fanout !== undefined ? { fanout: row.fanout.score } : {}),
    ...(row.safety !== undefined
      ? {
          containsSecret: row.safety.containsSecret,
          containsPii: row.safety.containsPii,
        }
      : {}),
  };
}

async function persistSeedManifest(input: {
  projectRoot: string;
  bankId: string;
  prepared: PreparedSeed;
  retainedIds: Set<string>;
  relevance?: RelevanceReport;
  budgetFactIds?: Set<string>;
}): Promise<void> {
  const previous =
    (await loadSeedManifest(input.projectRoot)) ??
    createEmptyManifest(input.bankId);
  const manifest = nextManifest(
    previous,
    input.bankId,
    input.prepared,
    input.retainedIds,
    input.relevance || input.budgetFactIds
      ? {
          ...(input.relevance
            ? {
                settleEmptyPaths: new Set(input.relevance.settleEmptyPaths),
                reopenPaths: new Set(input.relevance.reopenPaths),
              }
            : {}),
          ...(input.budgetFactIds !== undefined
            ? { budgetFactIds: input.budgetFactIds }
            : {}),
        }
      : undefined,
  );
  await saveSeedManifest(input.projectRoot, manifest);
  if (input.retainedIds.size > 0) {
    await clearTombstonesForIds(input.projectRoot, input.retainedIds);
  }
}

async function runPostSeedMentalModelRefresh(input: {
  client: HindsightClient;
  projectRoot: string;
  bankId: string;
}): Promise<void> {
  const templatePath = bankTemplatePath(input.projectRoot);
  if (!(await pathExists(templatePath))) {
    console.log("");
    console.log(
      "Skipping --refresh-mental-models: bank template not found. Run `orto configure` first.",
    );
    return;
  }
  const template = await readJsonFile<HindsightBankTemplate>(templatePath);
  if (template.mental_models.length === 0) {
    console.log("");
    console.log("Skipping --refresh-mental-models: template declares no models.");
    return;
  }

  console.log("");
  console.log(
    `Refreshing ${template.mental_models.length} declared mental model(s)...`,
  );
  console.log(
    "Note: models with refresh_after_consolidation may also refresh after consolidation; this is an explicit opt-in refresh after retain.",
  );

  const result = await refreshDeclaredMentalModels({
    client: input.client,
    bankId: input.bankId,
    template,
  });
  console.log(
    `Refreshed ${result.refreshed.length} mental model(s): ${result.refreshed.join(", ")}`,
  );
}

export interface RetainDecisions {
  /**
   * Ask yes/no questions on the CLI (plan confirmation, retry of failed
   * sections, one more try for thin sections). Callers set this only when
   * stdin and stdout are TTYs and `--yes` was not passed; otherwise nothing
   * is ever prompted.
   */
  interactive: boolean;
  /** Yes/no answer source; defaults to the line prompt on stdin. */
  confirm?: (question: string) => Promise<boolean>;
}

export interface RetainRunResult {
  retainedIds: Set<string>;
  /** Sections still failed at the end (after any interactive retry). */
  failed: number;
  /** Document ids of the sections still failed. */
  failedIds: string[];
  /** Sections handed to the retain loop (0 when the operator declined). */
  attempted: number;
  /** The operator answered no to the plan confirmation; nothing was sent. */
  declined: boolean;
  /** Thin-section check outcome (retries, gaps, empty documents). */
  thinDocuments: ThinDocumentReport;
}

/** Fail the process when a section failed, or retains ran and none stuck. */
export function retainExitFailed(result: {
  failed: number;
  attempted: number;
  retained: number;
}): boolean {
  return result.failed > 0 || (result.attempted > 0 && result.retained === 0);
}

function mergeThinReports(
  into: ThinDocumentReport,
  from: ThinDocumentReport,
): void {
  into.thin.push(...from.thin);
  into.empty.push(...from.empty);
  into.repaired.push(...from.repaired);
  into.lost.push(...from.lost);
  into.unchecked.push(...from.unchecked);
  Object.assign(into.counts, from.counts);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Shared retain-execution loop for both `seed` and `store`: same client
 * call, same sync/async modes, same progress/warning output. `store` must
 * not reimplement this: it only decides *which* prepared items to pass in.
 */
export async function retainPreparedItems(input: {
  client: HindsightClient;
  bankId: string;
  items: RetainItem[];
  asyncRetain: boolean;
  retryHint: string;
  decisions?: RetainDecisions;
  now?: () => number;
}): Promise<RetainRunResult> {
  const { client, bankId, items, asyncRetain, retryHint } = input;
  const now = input.now ?? Date.now;
  const interactive = input.decisions?.interactive ?? false;
  const confirm =
    input.decisions?.confirm ?? ((question: string) => promptYesNo(question));
  const retainedIds = new Set<string>();
  const thinDocuments = emptyThinDocumentReport();
  /** document_id -> why it failed; cleared when a retry succeeds. */
  const failures = new Map<string, string>();
  const byId = new Map(items.map((item) => [item.document_id, item]));
  const runStartedAt = now();

  const finish = (declined: boolean): RetainRunResult => ({
    retainedIds,
    failed: failures.size,
    failedIds: [...failures.keys()],
    attempted: declined ? 0 : items.length,
    declined,
    thinDocuments,
  });

  for (const line of formatRetainPlanLines(buildRetainPlan(items), asyncRetain)) {
    console.log(line);
  }
  console.log("");
  if (interactive) {
    if (!(await confirm("Proceed?"))) {
      console.log("Cancelled. Nothing was sent to Hindsight.");
      return finish(true);
    }
    console.log("");
  }
  printRetainWarning(items.length, asyncRetain);

  /** Per-section progress with a time estimate from the running average. */
  const startPass = (total: number) => {
    const startedAt = now();
    let completed = 0;
    return {
      total,
      startedAt,
      done(
        item: RetainItem,
        memories: number | undefined,
        seconds: number,
        perFile = false,
      ): void {
        completed += 1;
        const remainingSeconds = estimateRemainingSeconds(
          (now() - startedAt) / 1000,
          completed,
          total,
        );
        console.log(
          formatSectionProgressLine({
            index: completed,
            total,
            documentId: item.document_id,
            memories,
            seconds,
            perFile,
            remainingSeconds,
          }),
        );
      },
    };
  };

  /** Run the thin check for items; documents lost to a retry become failures. */
  const checkThin = async (
    checkItems: readonly RetainItem[],
  ): Promise<ThinDocumentReport> => {
    const report = await repairThinDocuments({
      client,
      bankId,
      items: checkItems,
    });
    mergeThinReports(thinDocuments, report);
    for (const id of report.lost) {
      retainedIds.delete(id);
      failures.set(
        id,
        "deleted for a thin-section retry and could not be stored again",
      );
    }
    return report;
  };

  const syncPass = async (passItems: RetainItem[]): Promise<boolean> => {
    const total = passItems.length;
    const progress = startPass(total);
    for (const [index, item] of passItems.entries()) {
      const n = index + 1;
      const pct = formatPercent(n - 1, total);
      console.log(`  [${n}/${total}] ${pct}  starting  ${item.document_id}`);
      const startedAt = now();
      try {
        await client.retain(bankId, { items: [item], async: false });
        retainedIds.add(item.document_id);
        failures.delete(item.document_id);
        const report = await checkThin([item]);
        if (report.lost.includes(item.document_id)) {
          console.error(
            `  [${n}/${total}] failed    ${item.document_id}: ${failures.get(item.document_id) ?? "lost"}`,
          );
          continue;
        }
        progress.done(
          item,
          report.counts[item.document_id],
          (now() - startedAt) / 1000,
        );
      } catch (error) {
        const message = errorMessage(error);
        failures.set(item.document_id, message);
        console.error(`  [${n}/${total}] failed    ${item.document_id}: ${message}`);
        if (isAuthError(error)) {
          console.error("");
          console.error(formatError(error));
          console.error("Stopping early, fix auth and re-run. Example:");
          console.error(`  ${retryHint}`);
          return true;
        }
      }
    }
    return false;
  };

  const asyncPass = async (passItems: RetainItem[]): Promise<boolean> => {
    console.log(
      `Submitting ${passItems.length} item(s) asynchronously to Hindsight...`,
    );
    // One request per source file, so each operation maps to the file whose
    // items it carries. A failed or timed-out operation then drops only that
    // file from the manifest instead of aborting the whole batch (#138).
    const groups = groupItemsBySource(passItems);
    const submitted: Array<{
      source: string;
      items: RetainItem[];
      operationIds: string[];
    }> = [];
    let stopped = false;
    for (const [source, groupItems] of groups) {
      try {
        const response = await client.retain(bankId, {
          items: groupItems,
          async: true,
        });
        submitted.push({
          source,
          items: groupItems,
          operationIds: collectOperationIds(response),
        });
      } catch (error) {
        const message = errorMessage(error);
        for (const item of groupItems) {
          failures.set(item.document_id, `submit failed: ${message}`);
        }
        console.error(`  ${source}: submit failed: ${message}`);
        if (isAuthError(error)) {
          console.error("");
          console.error(formatError(error));
          console.error("Stopping early, fix auth and re-run. Example:");
          console.error(`  ${retryHint}`);
          stopped = true;
          break;
        }
      }
    }

    const progress = startPass(
      submitted.reduce((sum, group) => sum + group.items.length, 0),
    );
    let lastDoneAt = now();
    for (const group of submitted) {
      if (group.operationIds.length === 0) {
        console.log(
          `Async retain submitted for ${group.source} (no operation id returned). Watch the Hindsight dashboard for progress.`,
        );
      }
      let failure: string | undefined;
      for (const operationId of group.operationIds) {
        console.log(`Tracking operation ${operationId} (${group.source})...`);
        try {
          await pollOperationUntilDone(client, bankId, operationId);
        } catch (error) {
          failure = errorMessage(error);
          console.error(`  ${group.source}: ${failure}`);
          break;
        }
      }
      if (failure !== undefined) {
        for (const item of group.items) {
          failures.set(item.document_id, failure);
        }
        console.error(
          `  ${group.source} was not stored; it stays pending and will be retried on the next store.`,
        );
        continue;
      }
      for (const item of group.items) {
        retainedIds.add(item.document_id);
        failures.delete(item.document_id);
      }
      const report = await checkThin(group.items);
      const seconds = (now() - lastDoneAt) / 1000;
      lastDoneAt = now();
      for (const item of group.items) {
        if (report.lost.includes(item.document_id)) {
          console.error(
            `  ${item.document_id}: ${failures.get(item.document_id) ?? "lost"}`,
          );
          continue;
        }
        progress.done(item, report.counts[item.document_id], seconds, true);
      }
    }
    return stopped;
  };

  const runPass = (passItems: RetainItem[]): Promise<boolean> =>
    asyncRetain ? asyncPass(passItems) : syncPass(passItems);

  if (!asyncRetain) {
    console.log(
      `Retaining ${items.length} item(s) synchronously (LLM extraction per item).`,
    );
    console.log("Progress:");
  }
  let stoppedEarly = await runPass(items);

  // Decision: retry the failed sections (never on an auth stop, never with
  // --yes or without a TTY).
  while (interactive && !stoppedEarly && failures.size > 0) {
    const ids = [...failures.keys()];
    if (!(await confirm(`Retry the ${ids.length} failed section(s) now?`))) {
      break;
    }
    const retryItems = ids.flatMap((id) => {
      const item = byId.get(id);
      return item === undefined ? [] : [item];
    });
    thinDocuments.lost = thinDocuments.lost.filter((id) => !ids.includes(id));
    failures.clear();
    stoppedEarly = await runPass(retryItems);
  }

  printThinDocumentReport(thinDocuments);

  // Decision: one more try for sections the automatic retries left thin.
  if (interactive && thinDocuments.thin.length > 0) {
    const gapIds = thinDocuments.thin.map((gap) => gap.documentId);
    const question = `${gapIds.length} thin section(s) are still stored as a single memory. Try them once more?`;
    if (await confirm(question)) {
      thinDocuments.thin = [];
      const gapItems = gapIds.flatMap((id) => {
        const item = byId.get(id);
        return item === undefined ? [] : [item];
      });
      console.log("");
      const report = await checkThin(gapItems);
      printThinDocumentReport({ ...report, unchecked: [] });
    }
  }

  let memories = 0;
  let memoriesUnknown = 0;
  for (const id of retainedIds) {
    const count = thinDocuments.counts[id];
    if (count === undefined) {
      memoriesUnknown += 1;
    } else {
      memories += count;
    }
  }
  console.log("");
  for (const line of formatRetainSummaryLines({
    total: items.length,
    retained: retainedIds.size,
    memories,
    memoriesUnknown,
    elapsedSeconds: (now() - runStartedAt) / 1000,
    thin: thinDocuments,
    failures: [...failures].map(([documentId, message]) => ({
      documentId,
      message,
    })),
  })) {
    console.log(line);
  }

  return finish(false);
}

function groupItemsBySource(items: RetainItem[]): Map<string, RetainItem[]> {
  const groups = new Map<string, RetainItem[]>();
  for (const item of items) {
    const key = item.metadata?.source ?? item.document_id;
    const group = groups.get(key);
    if (group === undefined) {
      groups.set(key, [item]);
    } else {
      group.push(item);
    }
  }
  return groups;
}

function printRetainWarning(itemCount: number, asyncRetain: boolean): void {
  console.log("");
  console.log("============================================================");
  console.log("Hindsight is processing retain requests.");
  console.log(
    "Do not close this terminal or press Ctrl+C until Orto reports completion.",
  );
  if (asyncRetain) {
    console.log(
      "Async mode: Orto will poll Hindsight operation progress (processed/total when available).",
    );
  } else {
    console.log(
      `Sync mode: ${itemCount} item(s); each can take several seconds. Progress shows as percent of items.`,
    );
  }
  console.log(
    "Interrupting mid-retain can leave a partial bank; re-run seed (use --force if needed).",
  );
  console.log("============================================================");
  console.log("");
}


function printSeedPlan(input: {
  prepared: PreparedSeed;
  baseUrl: string;
  dryRun: boolean;
  asyncRetain: boolean;
}): void {
  const prefix = input.dryRun ? "[dry-run] " : "";
  const { prepared } = input;

  console.log(`${prefix}Seed for bank "${prepared.bankId}"`);
  console.log(`${prefix}Hindsight: ${input.baseUrl}`);
  console.log(`${prefix}Project root: ${prepared.projectRoot}`);
  if (prepared.commit) {
    console.log(`${prefix}Commit: ${prepared.commit}`);
  }
  if (!input.dryRun && input.asyncRetain) {
    console.log(`${prefix}Mode: async`);
  }
  if (prepared.audienceComparisons.length > 0) {
    for (const line of formatAudienceGateLines({
      comparisons: prepared.audienceComparisons,
      dryRun: input.dryRun,
    })) {
      console.log(line);
    }
  }
  const routedFacts = [
    ...prepared.factsToRetain,
    ...prepared.routedAwayFacts,
  ];
  if (
    routedFacts.some((fact) => fact.route !== undefined) ||
    prepared.skippedRoutedAway > 0
  ) {
    for (const line of formatBankRouteMapLines({
      facts: routedFacts,
      currentBankId: prepared.bankId,
      dryRun: input.dryRun,
    })) {
      console.log(line);
    }
  }
  console.log("");

  if (prepared.sources.length === 0) {
    console.log("No durable sources found.");
    console.log(
      "Looked for README.md, docs/**, and ADR files. Add project docs, then re-run.",
    );
    return;
  }

  const retainIds = new Set(prepared.factsToRetain.map((fact) => fact.id));
  const actionable = prepared.sources.filter(
    (s) => !s.unchanged && s.facts.some((fact) => retainIds.has(fact.id)),
  );
  const unchanged = prepared.sources.filter((s) => s.unchanged);
  const empty = prepared.sources.filter(
    (s) => !s.unchanged && s.facts.length === 0,
  );

  if (actionable.length > 0) {
    console.log(
      `${prefix}${input.dryRun ? "Would retain" : "Will retain"} ${prepared.factsToRetain.length} candidate(s) from ${actionable.length} source(s):\n`,
    );
    for (const source of actionable) {
      const facts = source.facts.filter((fact) => retainIds.has(fact.id));
      console.log(`  ${source.relativePath} (${facts.length} fact(s))`);
      for (const fact of facts) {
        console.log(
          `    - [${fact.bankKind?.id ?? fact.knowledgeKind} score=${fact.score}] ${fact.title}`,
        );
        console.log(`      id: ${fact.id}`);
        if (fact.route !== undefined) {
          console.log(
            `      bank: ${fact.route.bankId} (${fact.route.reason})`,
          );
        }
        const excerpt = fact.content.replace(/\s+/g, " ").trim().slice(0, 100);
        console.log(`      excerpt: ${excerpt}`);
        for (const link of fact.observationLinks ?? []) {
          console.log(`      ${link.relation}: ${link.observationId}`);
        }
      }
      console.log("");
    }
  } else {
    console.log(`${prefix}No new candidates to retain.\n`);
  }

  if (unchanged.length > 0) {
    console.log(
      `${prefix}Skipped ${unchanged.length} unchanged source(s) (use --force to re-seed):`,
    );
    for (const source of unchanged) {
      console.log(`  ${source.relativePath}`);
    }
    console.log("");
  }

  if (prepared.skippedTombstoned > 0) {
    console.log(
      `${prefix}Skipped ${prepared.skippedTombstoned} tombstoned fact(s) (use --force or change the source to retain again).`,
    );
    console.log("");
  }

  if (prepared.skippedAudienceReview > 0) {
    console.log(
      `${prefix}Held ${prepared.skippedAudienceReview} fact(s) for audience review (unknown permissions; never auto-retained):`,
    );
    for (const path of prepared.audienceReviewPaths) {
      console.log(`  ${path}`);
    }
    console.log("");
  }

  if (prepared.skippedAudienceNarrower > 0) {
    console.log(
      `${prefix}Refused ${prepared.skippedAudienceNarrower} fact(s) whose source audience is narrower than the bank:`,
    );
    for (const path of prepared.audienceNarrowerPaths) {
      console.log(`  ${path}`);
    }
    console.log("");
  }

  if (prepared.skippedRoutedAway > 0) {
    console.log(
      `${prefix}Routed away ${prepared.skippedRoutedAway} fact(s) to another bank (not retained into "${prepared.bankId}"):`,
    );
    for (const fact of prepared.routedAwayFacts) {
      console.log(
        `  ${fact.id} → ${fact.route?.bankId ?? "?"} (${fact.route?.reason ?? "map"})`,
      );
    }
    console.log("");
  }

  if (empty.length > 0) {
    console.log(
      `${prefix}Skipped ${empty.length} source(s) with no high-signal sections:`,
    );
    for (const source of empty) {
      console.log(
        `  ${source.relativePath}${source.skipReason ? ` — ${source.skipReason}` : ""}`,
      );
    }
    console.log("");
  }
}

function resolveFactExtract(input: {
  options: SeedOptions;
  baseUrl: string;
  apiKey: string | undefined;
  bankId: string;
}): ((fact: CandidateFact) => Promise<readonly string[]>) | undefined {
  if (input.options.extractFacts !== undefined) {
    return input.options.extractFacts;
  }
  const client = input.options.client;
  const contextFor = (fact: CandidateFact): string =>
    `durable project docs (${fact.provenance.kind}): ${fact.provenance.sourcePath}`;
  if (client !== undefined && typeof client.dryRunExtract === "function") {
    return (fact) =>
      client.dryRunExtract(input.bankId, {
        content: fact.content,
        context: contextFor(fact),
      });
  }
  if (client !== undefined) {
    return undefined;
  }
  const reader = new HindsightClient({
    baseUrl: input.baseUrl,
    ...(input.apiKey !== undefined ? { apiKey: input.apiKey } : {}),
  });
  return (fact) =>
    reader.dryRunExtract(input.bankId, {
      content: fact.content,
      context: contextFor(fact),
    });
}

async function applyCitationGate(input: {
  prepared: PreparedSeed;
  extract: (fact: CandidateFact) => Promise<readonly string[]>;
  judge: Judge;
  confidence: number;
  dryRun: boolean;
}): Promise<{
  prepared: PreparedSeed;
  lines: string[];
  settleEmptyPaths: string[];
  reopenPaths: string[];
  previewed: boolean;
}> {
  const updates = new Map<
    string,
    { drop: boolean; review: boolean; fact?: CandidateFact }
  >();
  const lines: string[] = [];
  let previewed = false;
  let warnedExtract = false;
  let warnedFallback = false;
  const prefix = input.dryRun ? "[dry-run] " : "";

  for (const fact of input.prepared.factsToRetain) {
    let texts: readonly string[];
    try {
      texts = await input.extract(fact);
      previewed = true;
    } catch {
      if (!warnedExtract) {
        console.log(
          "Warning: citation check skipped because dry-run extract failed. Sections are retained as written.",
        );
        warnedExtract = true;
      }
      continue;
    }
    const cleaned = texts.map((text) => text.trim()).filter((text) => text !== "");
    if (cleaned.length === 0) {
      lines.push(
        `${prefix}citation ${fact.id}: no extracted facts; section retained as written.`,
      );
      continue;
    }
    let judged;
    try {
      judged = await judgeSectionCitation({
        path: fact.provenance.sourcePath,
        section: fact.content,
        facts: cleaned,
        judge: input.judge,
        confidence: input.confidence,
      });
    } catch {
      if (!warnedExtract) {
        console.log(
          "Warning: citation check skipped because the judge refused the section. The section is retained as written.",
        );
        warnedExtract = true;
      }
      continue;
    }
    if (judged.fellBack) {
      if (!warnedFallback) {
        console.log(
          "Warning: citation check did not return Jev scores. Sections are retained as written.",
        );
        warnedFallback = true;
      }
      continue;
    }
    lines.push(
      ...formatCitationLines({
        factId: fact.id,
        decisions: judged.decisions,
        dryRun: input.dryRun,
        calls: judged.calls,
      }),
    );
    const kept = keptCitationText(judged.decisions);
    const review = judged.decisions.some((decision) => decision.verdict === "review");
    if (kept === undefined) {
      updates.set(fact.id, { drop: true, review });
      continue;
    }
    updates.set(fact.id, {
      drop: false,
      review,
      fact: { ...fact, content: kept },
    });
  }

  if (updates.size === 0) {
    return {
      prepared: input.prepared,
      lines,
      settleEmptyPaths: [],
      reopenPaths: [],
      previewed,
    };
  }

  const reviewPaths = new Set<string>();
  for (const fact of input.prepared.factsToRetain) {
    const update = updates.get(fact.id);
    if (update?.review === true) {
      reviewPaths.add(fact.provenance.sourcePath);
    }
  }

  const settleEmptyPaths: string[] = [];
  const sources = input.prepared.sources.map((source) => {
    if (!source.facts.some((fact) => updates.has(fact.id))) {
      return source;
    }
    const facts = source.facts.flatMap((fact) => {
      const update = updates.get(fact.id);
      if (update === undefined) {
        return [fact];
      }
      if (update.drop || update.fact === undefined) {
        return [];
      }
      return [update.fact];
    });
    const review = reviewPaths.has(source.relativePath);
    if (!review && facts.length === 0) {
      settleEmptyPaths.push(source.relativePath);
    }
    const next: PreparedSeed["sources"][number] = {
      ...source,
      facts,
      skipped: facts.length === 0,
    };
    if (facts.length === 0) {
      next.skipReason = review
        ? "citation held every extracted fact for review"
        : "citation dropped every extracted fact";
    } else {
      delete next.skipReason;
    }
    return next;
  });

  return {
    prepared: {
      ...input.prepared,
      sources,
      factsToRetain: input.prepared.factsToRetain.flatMap((fact) => {
        const update = updates.get(fact.id);
        if (update === undefined) {
          return [fact];
        }
        if (update.drop || update.fact === undefined) {
          return [];
        }
        return [update.fact];
      }),
    },
    lines,
    settleEmptyPaths,
    reopenPaths: [...reviewPaths],
    previewed,
  };
}

function resolveObservationRecall(input: {
  options: SeedOptions;
  baseUrl: string;
  apiKey: string | undefined;
}):
  | ((bankId: string, query: string) => Promise<readonly RecalledObservation[]>)
  | undefined {
  if (input.options.recallObservations !== undefined) {
    return input.options.recallObservations;
  }
  const client = input.options.client;
  if (client !== undefined && typeof client.recallObservations === "function") {
    return (bankId, query) => client.recallObservations(bankId, query);
  }
  if (client !== undefined) {
    return undefined;
  }
  const reader = new HindsightClient({
    baseUrl: input.baseUrl,
    ...(input.apiKey !== undefined ? { apiKey: input.apiKey } : {}),
  });
  return (bankId, query) => reader.recallObservations(bankId, query);
}

export async function runSeedCommand(options: SeedOptions = {}): Promise<void> {
  const result = await runSeed(options);
  if (
    retainExitFailed({
      failed: result.failed,
      attempted: result.attempted,
      retained: result.retained,
    })
  ) {
    process.exitCode = 1;
  }
}
