import {
  isBankAudience,
  type BankAudience,
} from "../config/audience.js";

export interface SnapshotFrontmatter {
  source_url?: string;
  source_revision?: string;
  imported_at?: string;
  source_audience?: BankAudience | "unknown";
}

export function parseSnapshotFrontmatter(
  content: string,
): SnapshotFrontmatter | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(content);
  if (!match || match.index !== 0) {
    return null;
  }
  const body = match[1] ?? "";
  const result: SnapshotFrontmatter = {};
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) {
      continue;
    }
    const colon = line.indexOf(":");
    if (colon <= 0) {
      continue;
    }
    const key = line.slice(0, colon).trim();
    const rawValue = line.slice(colon + 1).trim();
    const value = unquoteYamlScalar(rawValue);
    if (key === "source_url") {
      result.source_url = value;
    } else if (key === "source_revision") {
      result.source_revision = value;
    } else if (key === "imported_at") {
      result.imported_at = value;
    } else if (key === "source_audience") {
      if (value === "unknown" || isBankAudience(value)) {
        result.source_audience = value;
      }
    }
  }
  if (
    result.source_url === undefined &&
    result.source_revision === undefined &&
    result.imported_at === undefined &&
    result.source_audience === undefined
  ) {
    return null;
  }
  return result;
}

export function isExternalSnapshot(content: string): boolean {
  const frontmatter = parseSnapshotFrontmatter(content);
  return (
    frontmatter?.source_url !== undefined && frontmatter.source_url.length > 0
  );
}

function unquoteYamlScalar(value: string): string {
  if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
    try {
      return JSON.parse(value) as string;
    } catch {
      return value.slice(1, -1);
    }
  }
  if (value.startsWith("'") && value.endsWith("'") && value.length >= 2) {
    return value.slice(1, -1).replace(/''/g, "'");
  }
  return value;
}
