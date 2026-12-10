# External Durable Sources through MCP Clients

This document records the exploration recommendation for [issue #106](https://github.com/zanuka/orto/issues/106) and the shipped [`orto import`](https://github.com/zanuka/orto/issues/107) path.
It answers which MCP servers Orto treats as first-class readers, what read and revision contract adapters must satisfy, and how adopted external pages fit into config and the existing seed/store path.

## Recommendation Summary

Ship an **import-first, MCP-client-only, allowlist-gated** path.

- Orto acts as an MCP **client** of Notion, Confluence, and Google Docs servers the operator already runs.
- Orto never vendors SaaS API clients and never stores those credentials in `.orto/` config.
- [`orto import`](https://github.com/zanuka/orto/issues/107) is shipped: fetch a page through MCP, write a Markdown snapshot into the repo with source frontmatter, review it in a normal PR, then retain via `seed` / `store`.
- Direct retain from MCP into the bank without a repo snapshot is out of scope for v1.
- Default path stays git-only until the operator opts into `externalSources`.

## Shipped usage (`orto import`)

1. Configure harness MCP servers (Cursor `mcp.json` or `ORTO_MCP_CONFIG`). Put only server names in `.orto/config.json`:

```json
{
  "externalSources": {
    "mcp": {
      "notion": { "serverName": "notion" }
    },
    "allowlist": []
  }
}
```

2. Adopt and import explicitly (never silent):

```bash
orto import https://www.notion.so/... --add --to docs/external/architecture.md --dry-run
orto import https://www.notion.so/... --add --to docs/external/architecture.md
```

3. Re-import by URL or allowlist id (`ext:notion:...`). An unchanged `source_revision` is a no-op unless `--force`.
4. Review the snapshot in a PR, then `orto store --add-files docs/external/architecture.md` (or include the path in `store.allowlist`) before retain.
5. Secret-bearing page bodies are refused before write. Import never retains into the bank.
6. `orto prune --dry-run` re-checks allowlisted pages through MCP and lists page-gone / page-archived / page-moved candidates (unreachable is a warning only).
7. `orto status` treats snapshot-backed memories as supported only while the remote page still resolves.

```text
User MCP servers
  -> Orto MCP client adapters
  -> orto import
  -> repo Markdown snapshot
  -> store.allowlist propose/apply
  -> seed or store retain
  -> prune (page-gone / archived / moved)
```

## Non-Goals Preserved

- Never build or wrap Notion, Atlassian, or Google SaaS clients inside Orto.
- Never put connector API keys or OAuth tokens in `.orto/config.json` or `.orto/local/`.
- Never auto-adopt a new external page onto the allowlist.
- Never treat every page in a Notion workspace or Confluence space as seed-worthy.
- Never fork the extractor for provider-specific section grammars in v1.
- Never make cloud connectors the default path for a fresh `orto init`.

## Orto Read Contract

Each provider adapter maps vendor MCP tools onto this thin contract.
Import, re-import, prune, and audience checks all consume the same shape.

| Field | Purpose |
|-------|---------|
| `canonicalUrl` | Provenance and prune identity |
| `stablePageId` | Survives title or URL renames when the server provides one |
| `revision` | Opaque string Orto stores for incremental skip |
| `bodyMarkdown` | Normalized body for extract and seed |
| `audienceHint` | Optional visibility for [audience guard #110](https://github.com/zanuka/orto/issues/110) |
| `status` | `ok` / `gone` / `archived` / `moved` / `unreachable` for [prune #108](https://github.com/zanuka/orto/issues/108) |

Unreachable (network or auth failure) is never treated as gone.
Unchanged `revision` makes import a no-op.

Community or third-party MCP wrappers are acceptable only when they can satisfy this contract.
Orto pins tool names per official adapter and fails with an actionable message when the configured server lacks them.

## Provider Mapping

Prefer **official** servers the operator already runs.

### Notion (official `mcp.notion.com`)

- **Read**: `notion-fetch` (Notion-flavored Markdown).
- **Revision**: prefer `last_edited_time` from fetch metadata; store it as an opaque `revision` string.
- **Audience**: use fetch `visibility` when present (`private`, `shared_limited`, `teamspace`, `workspace`, `public`).
- **Fit**: strongest markdown-native of the three.

### Confluence (official Atlassian MCP v2)

- **Read**: `getConfluenceContent`.
- **Revision**: integer content version from the current page or `listConfluenceContentVersions` (newest first). Stringify the version for the opaque `revision` field.
- **Audience**: use space/page permission hints when the server exposes them; otherwise leave `audienceHint` unknown and keep the page in review for the audience guard.
- **Fit**: strongest revision contract of the three.

### Google Docs (Docs MCP and/or Drive MCP)

- **Read**: Docs `read_doc` (JSON document) or Drive `read_file_content` / export-to-markdown when available.
- **Revision**: Docs `revisionId` when present (often requires edit access). Fall back to Drive `etag` or `modifiedTime` when `revisionId` is unavailable.
- **Audience**: Drive visibility / sharing metadata when present.
- **Fit**: weakest markdown story. The adapter must convert Docs structure (or an exported markdown representation) into plain Markdown before `orto import` writes the snapshot.

## Config Sketch

Mirror `store.allowlist` (committed consent) versus seed-manifest hashes (local incremental state).

### Committed: `.orto/config.json`

```json
{
  "externalSources": {
    "mcp": {
      "notion": { "serverName": "notion" },
      "confluence": { "serverName": "atlassian" },
      "gdocs": { "serverName": "google-docs" }
    },
    "allowlist": [
      {
        "id": "ext:notion:PAGE_ID",
        "provider": "notion",
        "url": "https://www.notion.so/...",
        "mcp": "notion",
        "snapshotPath": "docs/external/architecture.md"
      }
    ]
  }
}
```

- `mcp.*.serverName`: name of an MCP server entry already configured in the operator's harness. No credential-bearing URLs.
- `allowlist[]`: explicit adopt list (propose, then apply), same consent model as `store --propose-adopt` / `--apply`.
- `snapshotPath`: repo-relative Markdown target for `orto import` and re-import.

Schema work lands with [#107](https://github.com/zanuka/orto/issues/107) in `src/config/schema.ts`.

### Local: `.orto/local/` (gitignored)

Extend the seed manifest or a sibling file:

```json
{
  "external": {
    "ext:notion:PAGE_ID": {
      "revision": "2026-12-06T21:00:00.000Z",
      "contentHash": "<sha256 of snapshot body>",
      "fetchedAt": "...",
      "canonicalUrl": "https://..."
    }
  }
}
```

- Unchanged `revision` → import/store no-op ([#107](https://github.com/zanuka/orto/issues/107)).
- Once the snapshot is on disk, retain skip continues to use content hash via `prepareSeed`, same as repo docs.

## Import-First Flow and Store Allowlist

1. Operator configures MCP server names under `externalSources.mcp` (no secrets in Orto).
2. Operator adopts an external page onto `externalSources.allowlist` (explicit `--add`, never silent).
3. `orto import <url>` (or import by allowlist id) reads through MCP, runs the import write-gate content secret scan, and writes Markdown with frontmatter:

   ```yaml
   ---
   source_url: https://...
   source_revision: "..."
   imported_at: "..."
   ---
   ```

4. Nothing is retained by import. The file lands through the repo's normal review.
5. `seed` / `store` picks up the snapshot like any other allowlisted markdown path.
6. Re-import of a changed revision updates the file; an unchanged revision is a no-op.
7. Edits to an adopted page follow the same propose, confirm, and queue-until-quiet rule as repo docs ([coding-agent bridge](./coding-agent-bridge.md)): enqueue under `.orto/local/store-queue.json`, drain when quiet.

## Section Splitting

Do not invent provider-specific section parsers in v1.

1. Adapters normalize to Markdown (Notion already; Confluence commonly returns Markdown; Docs needs conversion).
2. `orto import` writes the snapshot with source frontmatter.
3. Reuse heading-based extraction in `src/extractor/` (`orto:${relativePath}#${sectionSlug}`).

Non-markdown native formats are an adapter problem, not an extractor fork.

## Relationship to Follow-Up Issues

| Issue | Role |
|-------|------|
| [#107](https://github.com/zanuka/orto/issues/107) | Shipped: `orto import`, frontmatter, revision no-op, secret scan before write, MCP adapters in `src/external/` |
| [#108](https://github.com/zanuka/orto/issues/108) | Shipped: prune page-gone / archived / moved via MCP re-check; unreachable is a warning; status drift requires the page to still resolve |
| [#109](https://github.com/zanuka/orto/issues/109) | Shipped: free-path content secret scan before import write and before seed/store retain (no judge required) |
| [#110](https://github.com/zanuka/orto/issues/110) | Shipped: bank audience on share/profile, refuse narrower external pages and private repos into wider banks, hold unknown permissions in review, `--dry-run` prints the comparison |

No separate adapter issue is filed.
The MCP client adapter module and provider matrix (Notion / Confluence / Docs) ship as part of #107 so import has a real read path on day one.

## Open Questions Resolved

1. **Which MCP servers expose a stable read + revision contract today?** Official Notion, Atlassian Confluence v2, and Google Docs/Drive MCP, mapped above.
2. **Config shape (committed vs local)?** Committed `externalSources.mcp` + `externalSources.allowlist`; local revision and content-hash state under `.orto/local/`.
3. **Section splitting for non-markdown formats?** Normalize to Markdown in the adapter; reuse the existing heading extractor.
