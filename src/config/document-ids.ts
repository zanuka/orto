import { isRepoKeySlug } from "../extractor/document-id.js";
import { OrtoError } from "../utils/errors.js";
import type { OrtoConfig } from "./schema.js";
import { slugify } from "./schema.js";

export type DocumentIdMode =
  | { mode: "single" }
  | { mode: "qualified"; repoKey: string };

export function normalizeRepoKey(value: string): string {
  const trimmed = value.trim().toLowerCase();
  const slug = slugify(trimmed);
  if (!isRepoKeySlug(slug)) {
    throw new OrtoError(
      `Invalid repoKey "${value}"`,
      "Set repoKey to a lowercase slug (letters, digits, hyphens), e.g. acme-api. Do not use the directory name automatically.",
    );
  }
  return slug;
}

export function resolveDocumentIdMode(config: OrtoConfig): DocumentIdMode {
  if (config.multiRepoBank !== true) {
    return { mode: "single" };
  }
  if (config.repoKey === undefined || config.repoKey.trim() === "") {
    throw new OrtoError(
      'multiRepoBank is true but repoKey is missing',
      "Set repoKey in .orto/config.json to a stable slug for this repository (not the directory name), then re-run seed/prune.",
    );
  }
  return {
    mode: "qualified",
    repoKey: normalizeRepoKey(config.repoKey),
  };
}

export function repoKeyForExtraction(
  mode: DocumentIdMode,
): string | undefined {
  return mode.mode === "qualified" ? mode.repoKey : undefined;
}
