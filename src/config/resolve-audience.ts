import {
  resolveBankAudience,
  type BankAudience,
  type RepoVisibility,
} from "./audience.js";
import { loadShareConfig } from "./load.js";
import type { OrtoConfig } from "./schema.js";
import { detectRepoVisibility } from "../project/repo-visibility.js";

export async function resolveProjectBankAudience(input: {
  projectRoot: string;
  config: OrtoConfig;
}): Promise<BankAudience> {
  const share = await loadShareConfig(input.projectRoot);
  return resolveBankAudience({
    ...(input.config.audience !== undefined
      ? { audience: input.config.audience }
      : share?.audience !== undefined
        ? { audience: share.audience }
        : {}),
    profile: share?.profile ?? input.config.deploymentProfile ?? "local",
  });
}

export async function resolveRepoVisibilityForAudience(input: {
  projectRoot: string;
  override?: RepoVisibility;
}): Promise<RepoVisibility> {
  const detected = await detectRepoVisibility(input.projectRoot, {
    ...(input.override !== undefined ? { override: input.override } : {}),
  });
  return detected.visibility;
}
