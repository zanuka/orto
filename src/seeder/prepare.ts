import { readFile } from "node:fs/promises";
import {
  bankIsSharedBeyondMachine,
  buildAudienceComparison,
  normalizeRepoVisibility,
  refuseNarrowerAudience,
  type AudienceComparison,
  type BankAudience,
  type RepoVisibility,
} from "../config/audience.js";
import { extractFromSource } from "../extractor/extract.js";
import type { CandidateFact, ExtractedSource, ObservationLink } from "../extractor/types.js";
import type { RetainItem } from "../providers/hindsight/client.js";
import {
  isExternalSnapshot,
  parseSnapshotFrontmatter,
} from "../external/snapshot-frontmatter.js";
import { partitionSecretFacts } from "../scanner/content-secrets.js";
import { findDurableSources } from "../scanner/durable-sources.js";
import type { ScannerPolicy } from "../scanner/policy.js";
import { resolveGitCommit } from "../project/git.js";
import {
  createEmptyManifest,
  loadSeedManifest,
  type SeedManifest,
} from "./manifest.js";
import {
  resolveBankRouteMap,
  type BankRouteRule,
} from "./bank-route-map.js";
import { filterTombstonedFacts, loadTombstones } from "./tombstones.js";

export interface PreparedSeed {
  projectRoot: string;
  bankId: string;
  commit?: string;
  sources: PreparedSource[];
  factsToRetain: CandidateFact[];
  routedAwayFacts: CandidateFact[];
  skippedUnchanged: number;
  skippedEmpty: number;
  skippedTombstoned: number;
  skippedSecrets: number;
  secretSkipPaths: string[];
  audienceComparisons: AudienceComparison[];
  skippedAudienceReview: number;
  audienceReviewPaths: string[];
  skippedAudienceNarrower: number;
  audienceNarrowerPaths: string[];
  skippedRoutedAway: number;
}

export interface PreparedSource extends ExtractedSource {
  unchanged: boolean;
}

export async function prepareSeed(input: {
  projectRoot: string;
  bankId: string;
  force?: boolean;
  /**
   * Restrict extraction to these relative paths (used by `store` to retain a
   * selected subset instead of every discovered durable source). Omit to
   * process everything the scanner finds, which is seed's default.
   */
  only?: ReadonlySet<string>;
  scanner?: ScannerPolicy;
  bankAudience?: BankAudience;
  allowNarrowerAudience?: boolean;
  repoVisibility?: RepoVisibility;
  repoKey?: string;
  bankRoutes?: readonly BankRouteRule[];
}): Promise<PreparedSeed> {
  const commit = await resolveGitCommit(input.projectRoot);
  const allSources = await findDurableSources(input.projectRoot, input.scanner);
  const sources =
    input.only === undefined
      ? allSources
      : allSources.filter((s) => input.only?.has(s.relativePath));
  const manifest =
    (await loadSeedManifest(input.projectRoot)) ??
    createEmptyManifest(input.bankId);

  const tombstones = await loadTombstones(input.projectRoot);
  const force = input.force ?? false;
  const bankAudience = input.bankAudience ?? "private";
  const allowNarrowerAudience = input.allowNarrowerAudience ?? false;
  const bankRoutes = input.bankRoutes ?? [];
  const extractOptions = {
    ...(commit !== undefined ? { commit } : {}),
    ...(input.repoKey !== undefined ? { repoKey: input.repoKey } : {}),
  };
  const prepared: PreparedSource[] = [];
  const factsToRetain: CandidateFact[] = [];
  const routedAwayFacts: CandidateFact[] = [];
  const secretSkipPaths = new Set<string>();
  const audienceReviewPaths = new Set<string>();
  const audienceNarrowerPaths = new Set<string>();
  const audienceComparisons: AudienceComparison[] = [];
  let skippedUnchanged = 0;
  let skippedEmpty = 0;
  let skippedTombstoned = 0;
  let skippedSecrets = 0;
  let skippedAudienceReview = 0;
  let skippedAudienceNarrower = 0;
  let skippedRoutedAway = 0;

  let holdRepoLocalForReview = false;
  if (
    bankIsSharedBeyondMachine(bankAudience) &&
    input.repoVisibility !== undefined
  ) {
    const repoAudience = normalizeRepoVisibility(input.repoVisibility);
    const repoComparison = buildAudienceComparison({
      sourceLabel: "repository",
      sourceAudience: repoAudience,
      bankAudience,
    });
    audienceComparisons.push(repoComparison);
    if (repoComparison.verdict === "narrower" && !allowNarrowerAudience) {
      refuseNarrowerAudience(repoComparison);
    }
    if (repoComparison.verdict === "unknown") {
      holdRepoLocalForReview = true;
    }
  }

  for (const source of sources) {
    const content = await readFile(source.absolutePath, "utf8");
    const extracted = extractFromSource(source, content, extractOptions);

    const previous = manifest.sources[source.relativePath];
    const hashMatch =
      previous !== undefined && previous.contentHash === extracted.contentHash;
    const pendingIds = previous?.pendingFactIds ?? [];
    const unchanged = !force && hashMatch && pendingIds.length === 0;

    if (unchanged) {
      skippedUnchanged += 1;
      prepared.push({ ...extracted, unchanged: true });
      continue;
    }

    const { kept: afterTombstones, skipped } = filterTombstonedFacts(
      extracted.facts,
      extracted.contentHash,
      tombstones,
      force,
    );
    skippedTombstoned += skipped;
    const heuristicAfterTombstones = filterTombstonedFacts(
      extracted.heuristicSkips,
      extracted.contentHash,
      tombstones,
      force,
    ).kept;

    const secretsFromFacts = partitionSecretFacts(afterTombstones);
    const secretsFromHeuristics = partitionSecretFacts(heuristicAfterTombstones);
    const secretSkipped = [
      ...secretsFromFacts.secretSkipped,
      ...secretsFromHeuristics.secretSkipped,
    ];
    skippedSecrets += secretSkipped.length;
    for (const fact of secretSkipped) {
      secretSkipPaths.add(fact.provenance.sourcePath);
    }
    let kept = secretsFromFacts.kept;
    let heuristicSkips = secretsFromHeuristics.kept;

    const external = isExternalSnapshot(content);
    const frontmatter = external ? parseSnapshotFrontmatter(content) : null;
    const sourceAudience = frontmatter?.source_audience;
    if (external) {
      const pageComparison = buildAudienceComparison({
        sourceLabel: source.relativePath,
        sourceAudience: sourceAudience ?? "unknown",
        bankAudience,
      });
      audienceComparisons.push(pageComparison);
      if (pageComparison.verdict === "unknown") {
        skippedAudienceReview += kept.length + heuristicSkips.length;
        audienceReviewPaths.add(source.relativePath);
        kept = [];
        heuristicSkips = [];
      } else if (
        pageComparison.verdict === "narrower" &&
        !allowNarrowerAudience
      ) {
        skippedAudienceNarrower += kept.length + heuristicSkips.length;
        audienceNarrowerPaths.add(source.relativePath);
        kept = [];
        heuristicSkips = [];
      }
    } else if (holdRepoLocalForReview) {
      skippedAudienceReview += kept.length + heuristicSkips.length;
      audienceReviewPaths.add(source.relativePath);
      kept = [];
      heuristicSkips = [];
    }

    if (!force && hashMatch && pendingIds.length > 0) {
      const pending = new Set(pendingIds);
      const keptPending = [
        ...kept.filter((fact) => pending.has(fact.id)),
        ...heuristicSkips.filter((fact) => pending.has(fact.id)),
      ];
      if (keptPending.length === 0) {
        skippedUnchanged += 1;
        prepared.push({ ...extracted, unchanged: true });
        continue;
      }
      const routedPending = partitionByBankRoute({
        facts: keptPending,
        defaultBankId: input.bankId,
        rules: bankRoutes,
      });
      skippedRoutedAway += routedPending.away.length;
      routedAwayFacts.push(...routedPending.away);
      prepared.push({
        ...extracted,
        facts: [...routedPending.current, ...routedPending.away],
        heuristicSkips: [],
        unchanged: false,
      });
      factsToRetain.push(...routedPending.current);
      continue;
    }

    if (kept.length === 0) {
      skippedEmpty += 1;
      prepared.push({
        ...extracted,
        facts: kept,
        heuristicSkips,
        unchanged: false,
      });
      continue;
    }

    const routed = partitionByBankRoute({
      facts: kept,
      defaultBankId: input.bankId,
      rules: bankRoutes,
    });
    const routedHeuristics = partitionByBankRoute({
      facts: heuristicSkips,
      defaultBankId: input.bankId,
      rules: bankRoutes,
    });
    skippedRoutedAway += routed.away.length;
    routedAwayFacts.push(...routed.away);
    prepared.push({
      ...extracted,
      facts: [...routed.current, ...routed.away],
      heuristicSkips: [
        ...routedHeuristics.current,
        ...routedHeuristics.away,
      ],
      unchanged: false,
    });
    factsToRetain.push(...routed.current);
  }

  const result: PreparedSeed = {
    projectRoot: input.projectRoot,
    bankId: input.bankId,
    sources: prepared,
    factsToRetain,
    routedAwayFacts,
    skippedUnchanged,
    skippedEmpty,
    skippedTombstoned,
    skippedSecrets,
    secretSkipPaths: [...secretSkipPaths].sort(),
    audienceComparisons,
    skippedAudienceReview,
    audienceReviewPaths: [...audienceReviewPaths].sort(),
    skippedAudienceNarrower,
    audienceNarrowerPaths: [...audienceNarrowerPaths].sort(),
    skippedRoutedAway,
  };
  if (commit !== undefined) {
    result.commit = commit;
  }
  return result;
}

function stampBankRoute(
  fact: CandidateFact,
  defaultBankId: string,
  rules: readonly BankRouteRule[],
): CandidateFact {
  if (rules.length === 0) {
    return fact;
  }
  const route = resolveBankRouteMap({
    relativePath: fact.provenance.sourcePath,
    heading: fact.title,
    defaultBankId,
    rules,
  });
  return { ...fact, route };
}

function partitionByBankRoute(input: {
  facts: readonly CandidateFact[];
  defaultBankId: string;
  rules: readonly BankRouteRule[];
}): { current: CandidateFact[]; away: CandidateFact[] } {
  if (input.rules.length === 0) {
    return { current: [...input.facts], away: [] };
  }
  const current: CandidateFact[] = [];
  const away: CandidateFact[] = [];
  for (const fact of input.facts) {
    const stamped = stampBankRoute(fact, input.defaultBankId, input.rules);
    if (stamped.route?.bankId === input.defaultBankId) {
      current.push(stamped);
    } else {
      away.push(stamped);
    }
  }
  return { current, away };
}

function joinObservationIds(
  fact: CandidateFact,
  relation: ObservationLink["relation"],
): string | undefined {
  const ids = (fact.observationLinks ?? [])
    .filter((link) => link.relation === relation)
    .map((link) => link.observationId)
    .filter((id) => id !== "" && !id.includes("|"));
  if (ids.length === 0) {
    return undefined;
  }
  return ids.join("|");
}

export function toRetainItems(facts: CandidateFact[]): RetainItem[] {
  return facts.map((fact) => {
    const knowledgeTags =
      fact.bankKind !== undefined
        ? fact.bankKind.tags
        : [`knowledge:${fact.knowledgeKind}`];
    // Hindsight renders each metadata key as a line in the fact-extraction
    // prompt. Sending kind, knowledge_kind and title together collapsed
    // multi-rule sections into one memory on qwen2.5:7b, so metadata is kept to
    // what Orto reads back (source) plus provenance. Kind and knowledge kind
    // travel as tags, the title is in the content, the id is the document_id.
    const metadata: Record<string, string> = {
      source: fact.provenance.sourcePath,
    };
    if (fact.provenance.commit) {
      metadata.commit = fact.provenance.commit;
    }
    const supersedes = joinObservationIds(fact, "supersedes");
    const contradicts = joinObservationIds(fact, "contradicts");
    const supports = joinObservationIds(fact, "supports");
    const extendsIds = joinObservationIds(fact, "extends");
    if (supersedes !== undefined) {
      metadata.supersedes = supersedes;
    }
    if (contradicts !== undefined) {
      metadata.contradicts = contradicts;
    }
    if (supports !== undefined) {
      metadata.supports = supports;
    }
    if (extendsIds !== undefined) {
      metadata.extends = extendsIds;
    }

    return {
      content: fact.content,
      context: `durable project docs (${fact.provenance.kind}): ${fact.provenance.sourcePath}`,
      document_id: fact.id,
      timestamp: "unset",
      metadata,
      tags: ["orto", `kind:${fact.provenance.kind}`, ...knowledgeTags],
    };
  });
}

export interface NextManifestOptions {
  settleEmptyPaths?: ReadonlySet<string>;
  reopenPaths?: ReadonlySet<string>;
  budgetFactIds?: ReadonlySet<string>;
}

export function nextManifest(
  previous: SeedManifest | undefined,
  bankId: string,
  prepared: PreparedSeed,
  retainedFactIds: Set<string>,
  options?: NextManifestOptions,
): SeedManifest {
  const sources: SeedManifest["sources"] = {
    ...(previous?.bankId === bankId ? previous.sources : {}),
  };
  const now = new Date().toISOString();

  for (const source of prepared.sources) {
    if (options?.reopenPaths?.has(source.relativePath)) {
      delete sources[source.relativePath];
      continue;
    }
    if (source.unchanged) {
      continue;
    }
    if (source.facts.length === 0) {
      if (options?.settleEmptyPaths?.has(source.relativePath)) {
        sources[source.relativePath] = {
          contentHash: source.contentHash,
          factIds: [],
          seededAt: now,
        };
        continue;
      }
      delete sources[source.relativePath];
      continue;
    }
    const prior =
      previous?.bankId === bankId ? previous.sources[source.relativePath] : undefined;
    const hashContinues =
      prior !== undefined && prior.contentHash === source.contentHash;
    const budgetIds = options?.budgetFactIds;
    const inBudget =
      budgetIds === undefined
        ? []
        : source.facts.filter((fact) => budgetIds.has(fact.id));
    const deferredIds = inBudget
      .map((fact) => fact.id)
      .filter((id) => !retainedFactIds.has(id));
    const selectedIds = source.facts
      .map((fact) => fact.id)
      .filter((id) => retainedFactIds.has(id));
    const priorPending = prior?.pendingFactIds?.length ?? 0;
    if (deferredIds.length > 0 || (hashContinues && priorPending > 0)) {
      const already = hashContinues ? (prior?.factIds ?? []) : [];
      const deferred = new Set(deferredIds);
      const factIds = [...new Set([...already, ...selectedIds])].filter(
        (id) => !deferred.has(id),
      );
      const entry: SeedManifest["sources"][string] = {
        contentHash: source.contentHash,
        factIds,
        seededAt: now,
      };
      if (deferredIds.length > 0) {
        entry.pendingFactIds = deferredIds;
      }
      sources[source.relativePath] = entry;
      continue;
    }
    if (selectedIds.length === 0) {
      continue;
    }
    sources[source.relativePath] = {
      contentHash: source.contentHash,
      factIds: selectedIds,
      seededAt: now,
    };
  }

  return {
    version: 1,
    bankId,
    updatedAt: now,
    sources,
  };
}
