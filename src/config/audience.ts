import type { ExternalAudienceHint } from "../external/contract.js";
import { OrtoError } from "../utils/errors.js";
import type { DeploymentProfile } from "./profiles.js";

export const BANK_AUDIENCES = [
  "private",
  "shared_limited",
  "teamspace",
  "lan",
  "vpn",
  "org",
  "public",
] as const;

export type BankAudience = (typeof BANK_AUDIENCES)[number];

export type AudienceVerdict = "ok" | "narrower" | "unknown";

export type RepoVisibility = "private" | "internal" | "public" | "unknown";

export interface AudienceComparison {
  sourceLabel: string;
  sourceAudience: BankAudience | "unknown";
  bankAudience: BankAudience;
  verdict: AudienceVerdict;
  reason: string;
}

const AUDIENCE_RANK: Record<BankAudience, number> = {
  private: 0,
  shared_limited: 1,
  teamspace: 2,
  lan: 3,
  vpn: 4,
  org: 5,
  public: 6,
};

export function isBankAudience(value: string): value is BankAudience {
  return (BANK_AUDIENCES as readonly string[]).includes(value);
}

export function parseBankAudience(value: string): BankAudience {
  const normalized = value.trim().toLowerCase();
  if (!isBankAudience(normalized)) {
    throw new OrtoError(
      `Unknown bank audience "${value}"`,
      `Use one of: ${BANK_AUDIENCES.join(", ")}.`,
    );
  }
  return normalized;
}

export function bankAudienceFromProfile(
  profile: DeploymentProfile,
): BankAudience {
  switch (profile) {
    case "local":
      return "private";
    case "lan":
      return "lan";
    case "vpn":
      return "vpn";
    case "hindsight-cloud":
      return "org";
    case "public":
      return "public";
  }
}

export function normalizeExternalAudienceHint(
  hint: ExternalAudienceHint | undefined,
): BankAudience | "unknown" {
  if (hint === undefined || hint === "unknown") {
    return "unknown";
  }
  if (hint === "workspace") {
    return "lan";
  }
  return hint;
}

export function normalizeRepoVisibility(
  visibility: RepoVisibility,
): BankAudience | "unknown" {
  switch (visibility) {
    case "private":
      return "private";
    case "internal":
      return "vpn";
    case "public":
      return "public";
    case "unknown":
      return "unknown";
  }
}

export function compareAudience(
  sourceAudience: BankAudience | "unknown",
  bankAudience: BankAudience,
): AudienceVerdict {
  if (sourceAudience === "unknown") {
    return "unknown";
  }
  if (AUDIENCE_RANK[sourceAudience] < AUDIENCE_RANK[bankAudience]) {
    return "narrower";
  }
  return "ok";
}

export function resolveBankAudience(input: {
  audience?: BankAudience;
  profile?: DeploymentProfile;
}): BankAudience {
  if (input.audience !== undefined) {
    return input.audience;
  }
  if (input.profile !== undefined) {
    return bankAudienceFromProfile(input.profile);
  }
  return "private";
}

export function buildAudienceComparison(input: {
  sourceLabel: string;
  sourceAudience: BankAudience | "unknown";
  bankAudience: BankAudience;
}): AudienceComparison {
  const verdict = compareAudience(input.sourceAudience, input.bankAudience);
  let reason: string;
  if (verdict === "ok") {
    reason = `Source audience "${input.sourceAudience}" is not narrower than bank audience "${input.bankAudience}".`;
  } else if (verdict === "narrower") {
    reason = `Source audience "${input.sourceAudience}" is narrower than bank audience "${input.bankAudience}".`;
  } else {
    reason = `Source audience is unknown; keep in review and do not auto-retain into bank audience "${input.bankAudience}".`;
  }
  return {
    sourceLabel: input.sourceLabel,
    sourceAudience: input.sourceAudience,
    bankAudience: input.bankAudience,
    verdict,
    reason,
  };
}

export function refuseNarrowerAudience(comparison: AudienceComparison): never {
  throw new OrtoError(
    `Refusing retain: ${comparison.sourceLabel} audience "${comparison.sourceAudience}" is narrower than bank audience "${comparison.bankAudience}".`,
    "Use a narrower deployment profile (`orto share --profile local` or `vpn`), or pass --allow-narrower-audience to override explicitly.",
  );
}

export function formatAudienceGateLines(input: {
  comparisons: readonly AudienceComparison[];
  dryRun?: boolean;
  allowNarrower?: boolean;
}): string[] {
  const prefix = input.dryRun ? "[dry-run] " : "";
  const lines: string[] = [`${prefix}Audience guard:`];
  for (const comparison of input.comparisons) {
    const overrideNote =
      comparison.verdict === "narrower" && input.allowNarrower
        ? " (override allowed)"
        : "";
    lines.push(
      `${prefix}  ${comparison.sourceLabel}: source=${comparison.sourceAudience} bank=${comparison.bankAudience} → ${comparison.verdict}${overrideNote}`,
    );
  }
  return lines;
}

export function bankIsSharedBeyondMachine(audience: BankAudience): boolean {
  return AUDIENCE_RANK[audience] > AUDIENCE_RANK.private;
}
