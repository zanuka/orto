import { matchGlob } from "../scanner/glob.js";

export interface BankRouteRule {
  bankId: string;
  paths: readonly string[];
  headings?: readonly string[] | undefined;
}

export function normalizeBankRouteRules(
  rules: readonly {
    bankId: string;
    paths: readonly string[];
    headings?: readonly string[] | undefined;
  }[],
): BankRouteRule[] {
  return rules.map((rule) => ({
    bankId: rule.bankId,
    paths: [...rule.paths],
    ...(rule.headings !== undefined ? { headings: [...rule.headings] } : {}),
  }));
}

export type BankRouteSource = "map" | "default";

export interface BankRouteResolution {
  bankId: string;
  reason: string;
  source: BankRouteSource;
  matchedPath?: string;
  matchedHeading?: string;
}

export function resolveBankRouteMap(input: {
  relativePath: string;
  heading: string;
  defaultBankId: string;
  rules?: readonly BankRouteRule[];
}): BankRouteResolution {
  const path = normalizeRelPath(input.relativePath);
  const heading = input.heading.trim();
  for (const rule of input.rules ?? []) {
    const matchedPath = rule.paths.find((pattern) => matchGlob(pattern, path));
    if (matchedPath === undefined) {
      continue;
    }
    if (rule.headings !== undefined && rule.headings.length > 0) {
      const matchedHeading = rule.headings.find((pattern) =>
        matchHeading(pattern, heading),
      );
      if (matchedHeading === undefined) {
        continue;
      }
      return {
        bankId: rule.bankId,
        source: "map",
        matchedPath,
        matchedHeading,
        reason: `map:${matchedPath} + heading:${matchedHeading}`,
      };
    }
    return {
      bankId: rule.bankId,
      source: "map",
      matchedPath,
      reason: `map:${matchedPath}`,
    };
  }
  return {
    bankId: input.defaultBankId,
    source: "default",
    reason: "default",
  };
}

export function formatBankRouteMapLines(input: {
  facts: readonly {
    id: string;
    title: string;
    provenance: { sourcePath: string };
    route?: BankRouteResolution;
  }[];
  currentBankId: string;
  dryRun?: boolean;
}): string[] {
  if (input.facts.length === 0) {
    return [];
  }
  const prefix = input.dryRun ? "[dry-run] " : "";
  const lines = [`${prefix}Bank routing:`];
  for (const fact of input.facts) {
    const route = fact.route ?? {
      bankId: input.currentBankId,
      reason: "default",
      source: "default" as const,
    };
    const action =
      route.bankId === input.currentBankId ? "retain" : "skip-current";
    lines.push(
      `${prefix}  ${fact.provenance.sourcePath} / ${fact.title}: bank=${route.bankId} rule=${route.reason} → ${action}`,
    );
  }
  return lines;
}

function matchHeading(pattern: string, heading: string): boolean {
  const trimmed = pattern.trim();
  if (trimmed.length === 0) {
    return false;
  }
  if (trimmed.startsWith("/") && trimmed.lastIndexOf("/") > 0) {
    const last = trimmed.lastIndexOf("/");
    const body = trimmed.slice(1, last);
    const flags = trimmed.slice(last + 1);
    try {
      return new RegExp(body, flags).test(heading);
    } catch {
      return false;
    }
  }
  return heading.toLowerCase().includes(trimmed.toLowerCase());
}

function normalizeRelPath(path: string): string {
  return path.replace(/^\.\/+/, "").replace(/\\/g, "/");
}
