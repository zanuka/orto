import { OrtoError } from "../utils/errors.js";

const SECRET_WALK_MAX_DEPTH = 8;

export const SECRET_PATTERNS: ReadonlyArray<{ source: string; flags: string }> = [
  { source: "-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----", flags: "" },
  { source: "\\bsk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{16,}", flags: "" },
  { source: "\\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}", flags: "" },
  { source: "\\bAKIA[0-9A-Z]{16}\\b", flags: "" },
  { source: "\\bgh[pousr]_[A-Za-z0-9]{20,}", flags: "" },
  { source: "\\bgithub_pat_[A-Za-z0-9_]{20,}", flags: "" },
  { source: "\\bxox[baprs]-[A-Za-z0-9-]{10,}", flags: "" },
  { source: "\\bnpm_[A-Za-z0-9]{20,}", flags: "" },
  {
    source: "\\beyJ[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}\\.[A-Za-z0-9_-]{10,}",
    flags: "",
  },
  {
    source:
      "\\b(?:postgres|postgresql|mysql|mongodb(?:\\+srv)?|redis|amqp|amqps):\\/\\/[^:\\s'\"]+:[^@\\s'\"]+@",
    flags: "i",
  },
  {
    source:
      "\\b(?:api[_-]?key|apikey|secret|access[_-]?token|auth[_-]?token|password|passwd)\\b\\s*[=:]\\s*['\"]?[A-Za-z0-9_./+=-]{12,}",
    flags: "i",
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function secretPatterns(extraFlags: string): RegExp[] {
  return SECRET_PATTERNS.map(
    (pattern) => new RegExp(pattern.source, `${pattern.flags}${extraFlags}`),
  );
}

export function containsInlineSecret(value: unknown, depth = 0): boolean {
  if (depth > SECRET_WALK_MAX_DEPTH) {
    return true;
  }
  if (typeof value === "string") {
    return secretPatterns("").some((pattern) => pattern.test(value));
  }
  if (Array.isArray(value)) {
    return value.some((item) => containsInlineSecret(item, depth + 1));
  }
  if (isRecord(value)) {
    return Object.values(value).some((item) =>
      containsInlineSecret(item, depth + 1),
    );
  }
  return false;
}

export function redactInlineSecrets(text: string): string {
  let out = text;
  for (const pattern of secretPatterns("g")) {
    out = out.replace(pattern, "[redacted]");
  }
  return out;
}

export function assertNoInlineSecrets(
  sourceLabel: string,
  text: string,
): void {
  if (!containsInlineSecret(text)) {
    return;
  }
  throw new OrtoError(
    `Refused to write snapshot for ${sourceLabel}: content matched a secret pattern.`,
    "Remove secrets from the source page, then re-run orto import. The matched value is never printed.",
  );
}
