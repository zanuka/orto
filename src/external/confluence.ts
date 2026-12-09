import { OrtoError } from "../utils/errors.js";
import type {
  ExternalPageRead,
  ExternalToolCaller,
} from "./contract.js";

export const CONFLUENCE_GET_CONTENT_TOOL = "getConfluenceContent";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function extractConfluencePageId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    const pageId = parsed.searchParams.get("pageId");
    if (pageId && /^\d+$/.test(pageId)) {
      return pageId;
    }
    const match = parsed.pathname.match(/\/pages\/(\d+)(?:\/|$)/);
    return match?.[1];
  } catch {
    return undefined;
  }
}

export function mapConfluenceContentPayload(
  payload: unknown,
  requestedUrl: string,
): ExternalPageRead {
  if (!isRecord(payload)) {
    throw new OrtoError(
      "Confluence MCP getConfluenceContent returned an unexpected payload.",
      "Confirm the official Atlassian MCP server exposes getConfluenceContent.",
    );
  }

  const statusRaw = asString(payload.status)?.toLowerCase();
  if (
    statusRaw === "gone" ||
    statusRaw === "archived" ||
    statusRaw === "moved" ||
    statusRaw === "trashed" ||
    statusRaw === "deleted"
  ) {
    const status =
      statusRaw === "trashed" || statusRaw === "deleted" ? "gone" : statusRaw;
    const title = asString(payload.title);
    return {
      canonicalUrl: asString(payload.url) ?? requestedUrl,
      stablePageId:
        asString(payload.id) ??
        extractConfluencePageId(requestedUrl) ??
        requestedUrl,
      revision: String(
        asNumber(payload.version) ??
          asString(payload.revision) ??
          "unknown",
      ),
      bodyMarkdown: "",
      status,
      ...(title !== undefined ? { title } : {}),
    };
  }

  const versionObj = isRecord(payload.version) ? payload.version : undefined;
  const revisionValue =
    asNumber(payload.version) ??
    asNumber(versionObj?.number) ??
    asString(payload.revision) ??
    asString(versionObj?.when);

  const bodyMarkdown =
    asString(payload.markdown) ??
    asString(payload.bodyMarkdown) ??
    asString(payload.content) ??
    asString(
      isRecord(payload.body) && isRecord(payload.body.storage)
        ? payload.body.storage.value
        : undefined,
    );

  if (!bodyMarkdown) {
    throw new OrtoError(
      "Confluence MCP getConfluenceContent returned no markdown body.",
      "Confirm the tool returns Markdown or storage HTML that the adapter can normalize.",
    );
  }

  if (revisionValue === undefined) {
    throw new OrtoError(
      "Confluence MCP getConfluenceContent returned no content version.",
      "Use Atlassian MCP v2 so import can skip unchanged pages.",
    );
  }

  const canonicalUrl = asString(payload.url) ?? requestedUrl;
  const stablePageId =
    asString(payload.id) ??
    extractConfluencePageId(canonicalUrl) ??
    extractConfluencePageId(requestedUrl) ??
    canonicalUrl;

  const title = asString(payload.title);
  return {
    canonicalUrl,
    stablePageId,
    revision: String(revisionValue),
    bodyMarkdown,
    status: "ok",
    audienceHint: "unknown",
    ...(title !== undefined ? { title } : {}),
  };
}

export async function fetchConfluencePage(input: {
  url: string;
  serverName: string;
  callTool: ExternalToolCaller;
}): Promise<ExternalPageRead> {
  const pageId = extractConfluencePageId(input.url);
  try {
    const payload = await input.callTool(
      input.serverName,
      CONFLUENCE_GET_CONTENT_TOOL,
      pageId
        ? { id: pageId, contentId: pageId, cloudId: "auto" }
        : { url: input.url, cloudId: "auto" },
    );
    return mapConfluenceContentPayload(payload, input.url);
  } catch (error) {
    if (error instanceof OrtoError) {
      throw error;
    }
    return {
      canonicalUrl: input.url,
      stablePageId: pageId ?? input.url,
      revision: "unknown",
      bodyMarkdown: "",
      status: "unreachable",
    };
  }
}
