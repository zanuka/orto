export function formatDocumentId(input: {
  relativePath: string;
  sectionSlug?: string;
  repoKey?: string;
}): string {
  const path = input.relativePath.replace(/^\.\/+/, "").replace(/\\/g, "/");
  const base =
    input.repoKey !== undefined && input.repoKey.length > 0
      ? `orto:${input.repoKey}:${path}`
      : `orto:${path}`;
  if (input.sectionSlug !== undefined && input.sectionSlug.length > 0) {
    return `${base}#${input.sectionSlug}`;
  }
  return base;
}

export function isRepoKeySlug(value: string): boolean {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(value) && value.length <= 64;
}

export function looksLikeSourcePath(value: string): boolean {
  if (value.length === 0 || value.includes("://")) {
    return false;
  }
  return value.includes("/") || /\.[A-Za-z0-9]+$/.test(value);
}
