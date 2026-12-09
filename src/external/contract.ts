export const EXTERNAL_PAGE_STATUSES = [
  "ok",
  "gone",
  "archived",
  "moved",
  "unreachable",
] as const;

export type ExternalPageStatus = (typeof EXTERNAL_PAGE_STATUSES)[number];

export type ExternalAudienceHint =
  | "private"
  | "shared_limited"
  | "teamspace"
  | "workspace"
  | "public"
  | "unknown";

export interface ExternalPageRead {
  canonicalUrl: string;
  stablePageId: string;
  revision: string;
  bodyMarkdown: string;
  audienceHint?: ExternalAudienceHint;
  status: ExternalPageStatus;
  title?: string;
}

export interface ExternalFetchInput {
  url: string;
  serverName: string;
}

export type ExternalToolCaller = (
  serverName: string,
  toolName: string,
  args: Record<string, unknown>,
) => Promise<unknown>;
