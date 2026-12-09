import { OrtoError } from "../utils/errors.js";
import type {
  ExternalPageRead,
  ExternalToolCaller,
} from "./contract.js";

export const GDOCS_READ_DOC_TOOL = "read_doc";
export const GDRIVE_READ_FILE_TOOL = "read_file_content";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== ""
    ? value.trim()
    : undefined;
}

export function extractGoogleDocId(url: string): string | undefined {
  try {
    const parsed = new URL(url);
    const fromPath = parsed.pathname.match(/\/document\/d\/([^/]+)/);
    if (fromPath?.[1]) {
      return fromPath[1];
    }
    const id = parsed.searchParams.get("id");
    return id ?? undefined;
  } catch {
    return undefined;
  }
}

function docsStructuralToMarkdown(payload: Record<string, unknown>): string {
  const title = asString(payload.title);
  const body = payload.body;
  const lines: string[] = [];
  if (title) {
    lines.push(`# ${title}`, "");
  }

  if (typeof body === "string") {
    lines.push(body);
    return lines.join("\n").trim();
  }

  if (isRecord(body) && Array.isArray(body.content)) {
    for (const block of body.content) {
      if (!isRecord(block)) {
        continue;
      }
      if (isRecord(block.paragraph) && Array.isArray(block.paragraph.elements)) {
        const text = block.paragraph.elements
          .map((el) =>
            isRecord(el) && isRecord(el.textRun)
              ? asString(el.textRun.content) ?? ""
              : "",
          )
          .join("")
          .replace(/\n$/, "");
        if (text.trim() !== "") {
          lines.push(text, "");
        }
      }
    }
  }

  const markdown =
    asString(payload.markdown) ??
    asString(payload.content) ??
    asString(payload.text);
  if (markdown) {
    return markdown.trim();
  }

  return lines.join("\n").trim();
}

export function mapGoogleDocsPayload(
  payload: unknown,
  requestedUrl: string,
): ExternalPageRead {
  if (typeof payload === "string") {
    const docId = extractGoogleDocId(requestedUrl) ?? requestedUrl;
    return {
      canonicalUrl: requestedUrl,
      stablePageId: docId,
      revision: "unknown",
      bodyMarkdown: payload,
      status: "ok",
    };
  }

  if (!isRecord(payload)) {
    throw new OrtoError(
      "Google Docs MCP read returned an unexpected payload.",
      "Confirm Docs read_doc or Drive read_file_content is available.",
    );
  }

  const statusRaw = asString(payload.status)?.toLowerCase();
  if (statusRaw === "gone" || statusRaw === "archived" || statusRaw === "moved") {
    const title = asString(payload.title);
    return {
      canonicalUrl: asString(payload.url) ?? requestedUrl,
      stablePageId:
        asString(payload.id) ??
        asString(payload.documentId) ??
        extractGoogleDocId(requestedUrl) ??
        requestedUrl,
      revision:
        asString(payload.revisionId) ??
        asString(payload.etag) ??
        asString(payload.modifiedTime) ??
        "unknown",
      bodyMarkdown: "",
      status: statusRaw,
      ...(title !== undefined ? { title } : {}),
    };
  }

  const bodyMarkdown = docsStructuralToMarkdown(payload);
  if (!bodyMarkdown) {
    throw new OrtoError(
      "Google Docs MCP read returned no convertible body.",
      "Prefer an export-to-markdown tool, or ensure read_doc returns document structure.",
    );
  }

  const revision =
    asString(payload.revisionId) ??
    asString(payload.etag) ??
    asString(payload.modifiedTime) ??
    asString(payload.revision);
  if (!revision) {
    throw new OrtoError(
      "Google Docs MCP read returned no revisionId, etag, or modifiedTime.",
      "Grant edit or Drive metadata access so import can skip unchanged pages.",
    );
  }

  const canonicalUrl = asString(payload.url) ?? requestedUrl;
  const stablePageId =
    asString(payload.documentId) ??
    asString(payload.id) ??
    extractGoogleDocId(canonicalUrl) ??
    extractGoogleDocId(requestedUrl) ??
    canonicalUrl;

  const title = asString(payload.title);
  return {
    canonicalUrl,
    stablePageId,
    revision,
    bodyMarkdown,
    status: "ok",
    audienceHint: "unknown",
    ...(title !== undefined ? { title } : {}),
  };
}

export async function fetchGoogleDocsPage(input: {
  url: string;
  serverName: string;
  callTool: ExternalToolCaller;
}): Promise<ExternalPageRead> {
  const docId = extractGoogleDocId(input.url);
  try {
    let payload: unknown;
    try {
      payload = await input.callTool(input.serverName, GDOCS_READ_DOC_TOOL, {
        documentId: docId ?? input.url,
        id: docId ?? input.url,
      });
    } catch {
      payload = await input.callTool(input.serverName, GDRIVE_READ_FILE_TOOL, {
        fileId: docId ?? input.url,
        id: docId ?? input.url,
      });
    }
    return mapGoogleDocsPayload(payload, input.url);
  } catch (error) {
    if (error instanceof OrtoError) {
      throw error;
    }
    return {
      canonicalUrl: input.url,
      stablePageId: docId ?? input.url,
      revision: "unknown",
      bodyMarkdown: "",
      status: "unreachable",
    };
  }
}
