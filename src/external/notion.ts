import { OrtoError } from "../utils/errors.js";
import type {
  ExternalAudienceHint,
  ExternalPageRead,
  ExternalToolCaller,
} from "./contract.js";

export const NOTION_FETCH_TOOL = "notion-fetch";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

function mapAudience(value: unknown): ExternalAudienceHint | undefined {
  const raw = asString(value)?.toLowerCase();
  if (!raw) {
    return undefined;
  }
  if (
    raw === "private" ||
    raw === "shared_limited" ||
    raw === "teamspace" ||
    raw === "workspace" ||
    raw === "public"
  ) {
    return raw;
  }
  return "unknown";
}

export function extractNotionPageId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    if (!/(^|\.)notion\.(so|site)$/i.test(parsed.hostname)) {
      return undefined;
    }
    const fromQuery =
      parsed.searchParams.get("p") ?? parsed.searchParams.get("page_id");
    if (fromQuery) {
      const compact = fromQuery.replace(/-/g, "");
      if (/^[a-f0-9]{32}$/i.test(compact)) {
        return compact.toLowerCase();
      }
    }
    const match =
      parsed.pathname.match(/([a-f0-9]{32})(?:[/?#]|$)/i) ??
      parsed.pathname.match(/-([a-f0-9]{32})$/i) ??
      parsed.pathname.match(
        /([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i,
      );
    if (!match?.[1]) {
      return undefined;
    }
    return match[1].replace(/-/g, "").toLowerCase();
  } catch {
    return undefined;
  }
}

export function mapNotionFetchPayload(
  payload: unknown,
  requestedUrl: string,
): ExternalPageRead {
  if (typeof payload === "string") {
    const pageId = extractNotionPageId(requestedUrl) ?? requestedUrl;
    return {
      canonicalUrl: requestedUrl,
      stablePageId: pageId,
      revision: "unknown",
      bodyMarkdown: payload,
      status: "ok",
    };
  }

  if (!isRecord(payload)) {
    throw new OrtoError(
      "Notion MCP fetch returned an unexpected payload.",
      "Confirm the official Notion MCP server exposes notion-fetch.",
    );
  }

  const metadata = isRecord(payload.metadata) ? payload.metadata : payload;
  const statusRaw = asString(payload.status)?.toLowerCase();
  if (statusRaw === "gone" || statusRaw === "archived" || statusRaw === "moved") {
    const title = asString(metadata.title);
    return {
      canonicalUrl: asString(metadata.url) ?? requestedUrl,
      stablePageId:
        asString(metadata.id) ??
        extractNotionPageId(requestedUrl) ??
        requestedUrl,
      revision: asString(metadata.last_edited_time) ?? asString(metadata.revision) ?? "unknown",
      bodyMarkdown: "",
      status: statusRaw,
      ...(title !== undefined ? { title } : {}),
    };
  }

  const bodyMarkdown =
    asString(payload.markdown) ??
    asString(payload.text) ??
    asString(payload.content) ??
    (typeof payload.data === "string" ? payload.data : undefined);

  if (!bodyMarkdown) {
    throw new OrtoError(
      "Notion MCP fetch returned no markdown body.",
      "Confirm notion-fetch returns Notion-flavored Markdown for the page.",
    );
  }

  const canonicalUrl =
    asString(metadata.url) ?? asString(payload.url) ?? requestedUrl;
  const stablePageId =
    asString(metadata.id) ??
    asString(payload.id) ??
    extractNotionPageId(canonicalUrl) ??
    extractNotionPageId(requestedUrl) ??
    canonicalUrl;
  const revision =
    asString(metadata.last_edited_time) ??
    asString(payload.last_edited_time) ??
    asString(metadata.revision) ??
    asString(payload.revision);
  if (!revision) {
    throw new OrtoError(
      "Notion MCP fetch returned no last_edited_time revision.",
      "Use the official Notion MCP server so import can skip unchanged pages.",
    );
  }

  const audienceHint = mapAudience(
    metadata.visibility ?? payload.visibility ?? metadata.audience,
  );
  const title = asString(metadata.title) ?? asString(payload.title);

  return {
    canonicalUrl,
    stablePageId: stablePageId.replace(/-/g, ""),
    revision,
    bodyMarkdown,
    status: "ok",
    ...(audienceHint !== undefined ? { audienceHint } : {}),
    ...(title !== undefined ? { title } : {}),
  };
}

export async function fetchNotionPage(input: {
  url: string;
  serverName: string;
  callTool: ExternalToolCaller;
}): Promise<ExternalPageRead> {
  try {
    const payload = await input.callTool(input.serverName, NOTION_FETCH_TOOL, {
      id: input.url,
    });
    return mapNotionFetchPayload(payload, input.url);
  } catch (error) {
    if (error instanceof OrtoError) {
      throw error;
    }
    return {
      canonicalUrl: input.url,
      stablePageId: extractNotionPageId(input.url) ?? input.url,
      revision: "unknown",
      bodyMarkdown: "",
      status: "unreachable",
    };
  }
}
