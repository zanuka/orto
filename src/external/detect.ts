import type { ExternalProvider } from "../config/schema.js";
import { OrtoError } from "../utils/errors.js";

export function detectExternalProvider(
  url: string,
): ExternalProvider | undefined {
  try {
    const host = new URL(url).hostname.toLowerCase();
    if (/(^|\.)notion\.(so|site)$/.test(host)) {
      return "notion";
    }
    if (
      host.includes("atlassian.net") ||
      host.includes("jira.com") ||
      /(^|\.)confluence\./.test(host)
    ) {
      return "confluence";
    }
    if (
      host === "docs.google.com" ||
      host === "drive.google.com"
    ) {
      return "gdocs";
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function requireExternalProvider(input: {
  url: string;
  provider?: ExternalProvider;
}): ExternalProvider {
  if (input.provider) {
    return input.provider;
  }
  const detected = detectExternalProvider(input.url);
  if (detected) {
    return detected;
  }
  throw new OrtoError(
    `Could not detect an external provider for ${input.url}.`,
    "Pass --provider notion|confluence|gdocs.",
  );
}

export function externalAllowlistId(
  provider: ExternalProvider,
  stablePageId: string,
): string {
  return `ext:${provider}:${stablePageId}`;
}
