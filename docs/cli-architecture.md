# Orto CLI Architecture

Contributor guide to how the CLI is structured and how the main commands work. Read this alongside [AGENTS.md](../AGENTS.md) and [ROADMAP.md](../ROADMAP.md).

## Mental model

Orto turns **durable project knowledge** already in a repo into a configured [Hindsight](https://hindsight.vectorize.io) memory bank so coding agents inherit shared context.

It is **not** a general multi-agent orchestrator. It is a local-first config + curation CLI with clear stage boundaries:

1. Discover durable sources (scanner)
2. Extract high-signal candidates (extractor)
3. Generate bank templates (provider template)
4. Retain into the memory system (seeder), driven by `seed` (bootstrap scan) or `store` (ongoing operator-selected subset; same retain path)
5. Prune stale bank documents (`prune`: path-gone / section-gone / explicit; local tombstones)
6. Emit agent integration snippets (MCP configs, optional AGENTS.md / Cursor rules, Firstmate `project-bank` skill)

Prefer missing a weak fact over injecting noise.

## Architecture overview

```mermaid
flowchart LR
  subgraph cli [CLI commands]
    initCmd[init]
    configureCmd[configure]
    seedCmd[seed]
    storeCmd[store]
    pruneCmd[prune]
    dockerCmd[docker]
    mcpCmd[mcp]
  end

  subgraph core [Domain modules]
    project[project root detect]
    config[config Zod schema]
    scanner[scanner]
    extractor[extractor]
    template[Hindsight template]
    seeder[seeder manifest prune tombstones]
    client[Hindsight HTTP client]
    integration[integration snippets]
    dockerHelper[docker helper]
  end

  subgraph disk [Project files]
    ortoDir[".orto/"]
    sources[README docs ADRs AGENTS]
    agentFiles[".cursor mcp AGENTS rules"]
  end

  subgraph remote [Hindsight]
    bank[Memory bank]
  end

  initCmd --> project --> config --> ortoDir
  configureCmd --> config
  configureCmd --> template --> ortoDir
  seedCmd --> scanner --> sources
  storeCmd --> scanner
  scanner --> extractor
  extractor --> seeder
  seeder -->|dry-run| seedCmd
  seeder -->|live retain| client --> bank
  seeder --> ortoDir
  pruneCmd --> seeder
  pruneCmd -->|list delete docs| client
  dockerCmd --> dockerHelper
  dockerHelper -->|local instance| bank
  mcpCmd --> config
  mcpCmd --> integration --> agentFiles
  integration -->|MCP URL| bank
```

### Seed pipeline detail

```mermaid
flowchart TD
  start[orto seed] --> loadCfg[Load .orto/config.json]
  loadCfg --> findSources[Scan durable sources]
  findSources --> extract[Extract candidate facts]
  extract --> hashCheck{Content hash unchanged?}
  hashCheck -->|yes and not --force| skip[Skip source]
  hashCheck -->|no or --force| candidates[Candidates to retain]
  candidates --> judge{--judge jev?}
  judge -->|no| dry{--dry-run?}
  judge -->|yes| recallObs[Recall up to 5 observations]
  recallObs --> relevance[Relevance, kind, and relation]
  relevance --> dry
  dry -->|yes| preview[Print candidates plus provenance]
  dry -->|no| retain[POST /v1/default/banks/id/memories]
  retain --> manifest[Write .orto/local/seed-manifest.json]
```

## Source layout

| Path | Responsibility |
|------|----------------|
| `src/cli.ts` | Commander entry: wires commands and flags |
| `src/commands/` | Command orchestration + user-facing output |
| `src/project/` | Project root detection, git commit lookup, worktree detection, captain-home registry |
| `src/config/` | Paths, Zod schema, load/save `.orto/config.json` + `share.json`, deployment profiles, bank audience guard, connection resolution |
| `src/scanner/` | Find durable docs (default README, STRATEGY.md / VISION.md, docs/**, ADRs, or `scanner.include` / `exclude` / `extensions`); skip `AGENTS.md`; `store`'s stricter denylist; free-path content secret scan (`content-secrets.ts`) before import write and before seed/store retain ([#109](https://github.com/zanuka/orto/issues/109)) |
| `src/external/` | MCP client adapters for optional external sources (Notion / Confluence / Google Docs): harness mcp.json resolution, read contract, provider mappers |
| `src/extractor/` | Conservative heuristics → candidate facts + provenance |
| `src/providers/hindsight/` | Bank template, mental-model helpers, HTTP retain / list / delete / bank-apply / mental-model client |
| `src/judge/` | Opt-in `Judge` port (`off` / `heuristic` / `jev`); `buildJevState` skips denylisted paths and inline secrets and caps state before the TypeSafe HTTP call; `seed --judge jev` runs the relevance gate, the knowledge-kind choice, retain-tag Choices (`layer` / `domain` / `stability` from `retain-tags.json`), a contradiction check, and `contains_secret` / `contains_pii` once per `document_id` (kind criteria in `knowledge-kinds.json`; up to 5 observation summaries). Confident supersedes or contradicts stamps observation metadata and does not delete the old item. A confident secret or personal-data answer is not retained. Citation then previews Hindsight's extracted facts (read-only) and asks once per section whether each fact is in the source. A high-confidence unsupported fact is not retained. `judgeWatcherGate` answers `durable_claim_changed` and `behavior_delta` for a future watch loop; there is no default `watch` CLI. `judgeMcpRetain` gates mid-session MCP retain (`allow` / `deny` / `suggest_seed_instead`) with a judge-off heuristic deny for chat-shaped payloads. `judgeRecallRanked` / `packRecallContext` optionally rerank recalled passages before context stuffing (`rank: true`); default packing stays pass-through. `judgeRecallVerified` optionally marks recalled passages `stale` when the source excerpt contradicts them (`verify: true` / `ORTO_JEV_RECALL_VERIFY`); default off. `judgeLookupRoute` optionally chooses `mental_model` | `reflect` | `recall` for an agent question (`route: true` / `ORTO_JEV_LOOKUP_ROUTE`); default off; harnesses call the matching Hindsight API. `judgeNeedsBank` optionally asks Noul `needs_project_bank` for any harness task request (`needsBank: true` / `ORTO_JEV_NEEDS_BANK`); default off; Firstmate MCP notes also document the gate. `judgeTaskFollowup` optionally asks Choice `followup` (`retain_to_bank` | `pr_only` | `both`) after a PR/merge/task summary (`followup: true` / `ORTO_JEV_TASK_FOLLOWUP`); default off; queues `orto store`/`seed`, never MCP-retain. `judgeEscalateDispatch` optionally asks Noul `needs_captain` + Choice `crewmate` from a provided charter list (`dispatch: true` / `ORTO_JEV_ESCALATE_DISPATCH`); default off; never invents crewmates. `judgeScoutSeedability` optionally gates scout/investigation reports (`scoutSeed: true` / `ORTO_JEV_SCOUT_SEEDABILITY`); default off; durable → queue store/seed, scratch → skip. `judgeBankRoute` optionally chooses a configured company-brain bank (`routeBanks: true` / `ORTO_JEV_BANK_ROUTE`); default off; fewer than two banks never prompts and seed keeps `in_scope`. `judgeDestinationKind` optionally chooses `institutional` | `personal_preference` | `temporal_episode` (`destinationKind: true` / `ORTO_JEV_DESTINATION_KIND`); default off; unconfigured Mem0 or Graphiti falls back to Hindsight with a warning; bank routing runs only when the provider stays Hindsight. `judgeShareSafety` gates `orto share --profile public|hindsight-cloud --judge jev`; share without `--judge` keeps Phase 4 checks. `pnpm eval:judge` scores offline keep/skip against the golden set with recorded answers; live Jev is `ORTO_EVAL_JUDGE_LIVE=1` only. `judgeAuditItem` asks `still_supported_by_repo`, `superseded`, and an `action` choice for `orto audit --judge jev`, then `biasAuditByLayer` applies layer-specific aging. `judgeMentalModelFreshness` asks `model_still_answers_source_query`, `new_evidence_since_refresh`, and leave/refresh/retarget_query/archive for pinned models. `judgeMissionFit` scores generated bank mission/directives on `configure --judge jev`. Hindsight code must not import TypeSafe |
| `src/watcher/` | Seed enqueue helper for the high-signal gate (`collectSeedEnqueue`). No filesystem watcher and no CLI command yet |
| `src/seeder/` | Prepare retain payload, incremental manifest, external revision state, prune planner, audit plan writer, tombstones (shared by `seed`, `store`, `audit`, `prune`, `import`) |
| `src/integration/` | MCP URL + harness snippets + AGENTS/Cursor rule emitters + Firstmate `project-bank` skill |
| `src/docker/` | Local Hindsight Docker run/stop/status plans |
| `src/utils/` | Shared FS helpers and actionable errors |

Keep these boundaries. Do not collapse scan → extract → retain into one opaque function. Integration emission stays separate from seeding.

## Happy path commands

```bash
pnpm install && pnpm build
node dist/cli.js init
node dist/cli.js configure
node dist/cli.js bank apply --dry-run
node dist/cli.js docker print
node dist/cli.js seed --dry-run
node dist/cli.js seed
node dist/cli.js store --dry-run
node dist/cli.js store --yes
node dist/cli.js import <url> --add --to docs/external/page.md --dry-run
node dist/cli.js prune --dry-run
node dist/cli.js share --profile local
node dist/cli.js mcp
node dist/cli.js mcp --write --dry-run
```

| Command | What it does |
|---------|----------------|
| `init` | Detect project root; prompt (or flags) for bank id + Docker container; write `.orto/config.json` |
| `configure` | Generate Hindsight bank template under `.orto/hindsight/`; optional `--apply`. `--judge jev` scores mission/directives fit, chooses extraction aggressiveness from a compact repo snapshot, writes `bankTemplate.extraction`, and may skip write on a low confident mission score unless `--yes` |
| `bank apply` | Create/update bank + directives + mental models from the template (`--dry-run`) |
| `share` | Write/validate `.orto/share.json` deployment profile (local/LAN/VPN/public/cloud) |
| `docs list` | Flat bank document inventory for scripts |
| `import` | Opt-in MCP client: fetch an allowlisted external page (or `--add` adopt), write a Markdown snapshot with source frontmatter; no retain. Unchanged revision is a no-op |
| `docker` | Print or run a local Hindsight container (`up` / `down` / `status` / `print` / `upgrade`); skipped under Cloud profile |
| `seed --dry-run` | Scan + extract; print candidates; no retain. `--judge jev` prints the relevance gate, calls TypeSafe, and may recall up to 5 observation summaries and preview extracted facts (both read-only). `--budget N` prints the ranked queue and a cutoff |
| `seed` | Retain candidates into Hindsight; update local seed manifest. Prints the plan, per-section progress with a time estimate, and a summary; asks yes/no questions on a TTY (see below); exits non-zero when a section failed or nothing was retained |
| `store --dry-run` | Print known/new/changed/unchanged/no-candidates buckets for allowlisted + discovered markdown; **no** API calls |
| `store` | Retain an operator-selected subset (allowlist, `--files`, or interactive pick) via the same seed retain path. `--propose-adopt --judge jev` prints new files to consider; `--apply` writes those paths and does not retain. `--judge jev` on changed files runs the edit durability gate before retain |
| `status` | Bounded bank drift line (`supported / sampled` and a date). Judge off compares source presence. `--judge jev` asks `still_supported_by_repo` for at most 50 memories |
| `audit --judge jev` | Read-only prune/refresh plan: judge bank documents one at a time; write `.orto/local/audit-plan.json` (skipped with `--dry-run`); never mutates the bank. Prints the same drift summary |
| `prune --dry-run` | List path-gone / section-gone / explicit candidates (read-only document list); no deletes |
| `prune` | Delete selected bank documents; write local tombstones under `.orto/local/` |
| `prune --plan` / `--apply` | Preview or apply an audit plan (`refresh_mental_model`, archive, supersede provenance; deletes only with `--allow-delete`) |
| `mental-model propose --judge jev` | Propose standing catalog questions; optional `--apply` multi-selects and creates models (template write by default) |
| `mcp` | Print ready-to-paste MCP snippets (bank-scoped server names); optional `--write` / `--check` / AGENTS / Cursor rules / Firstmate |

Common flags:

- `--dry-run`: preview without mutating (`seed --dry-run` does not retain; with `--judge jev` it may recall observation summaries and preview extracted facts, both read-only; `audit --dry-run` prints the plan table without writing `audit-plan.json`; prune may list documents read-only)
- `--force`: overwrite config/template/MCP entry, or re-seed unchanged / tombstoned sources
- `--yes` / `-y`: on `init`, accept defaults; on `prune`, apply an explicit `--source` / `--document-id` selection
- `--bank-id <id>`: Hindsight bank id on `init` (project-specific; many banks can share one server)
- `--container-name <name>`: local Docker container on `init` (shared Hindsight server)
- `--hindsight-url <url>`: override Hindsight base URL for this run
- `--api-key <key>`: override API key for this run (seed / store / prune) or enable tenant auth (docker) / print auth snippets (mcp)
- `--async`: submit retain asynchronously to Hindsight
- `--judge <id>`: `off`, `heuristic` (default), or `jev` (hosted TypeSafe, optional; needs `ORTO_TYPESAFE_API_KEY`) on seed / store / audit / prune
- `--confidence <n>`: minimum confidence to apply a Jev decision (default `0.8`; see [jev.md](./jev.md))
- `--strict`: with `--judge jev`, fail on TypeSafe network/API errors instead of falling back to heuristics

## Config and generated files

Version-controlled (commit these):

```text
.orto/
  config.json                 # project name, bankId, provider, optional deploymentProfile + hindsightBaseUrl + docker
  share.json                  # deployment profile + non-secret base URL (commit)
  hindsight/
    bank-template.json        # importable Hindsight bank template (version "1")
```

Local / gitignored state (do **not** commit secrets or machine-local seed state):

```text
.orto/
  local/
    seed-manifest.json        # content hashes + fact ids for incremental seed
    tombstones.json           # pruned document ids so seed/store skip unchanged re-retain
  cache/
```

`config.json` keeps `root: "."` (portable). Bank id defaults to a slug of the project name (directory name), never hardcoded to `orto`.

Optional config fields:

- `deploymentProfile`: `local` / `lan` / `vpn` / `public` / `hindsight-cloud` (also in `share.json`)
- `hindsightBaseUrl`: default Hindsight server for this project (still overridable by env/CLI/share)
- `docker.containerName` / `docker.volumeName`: local Docker helper defaults (shared server; not 1:1 with `bankId`)

**Never** put API keys in version-controlled config. Use env vars or `--api-key`.

## Environment variables and shell one-liners

### Resolution order

**Base URL**

1. `--hindsight-url`
2. `hindsightBaseUrl` in `.orto/config.json`
3. `ORTO_HINDSIGHT_URL` or `HINDSIGHT_URL`
4. Default: `http://localhost:8888`

**API key**

1. `--api-key`
2. `ORTO_HINDSIGHT_API_KEY` or `HINDSIGHT_API_KEY`
3. Omit header if unset (fine for unauthenticated local servers)

Live retain sends `Authorization: Bearer <key>` when a key is present.

### Prefixed env assignment

```bash
ORTO_HINDSIGHT_API_KEY=your-real-key node dist/cli.js seed
```

This is **shell** syntax, not a Node-specific feature:

1. The shell sets `ORTO_HINDSIGHT_API_KEY` only for the following process.
2. `node dist/cli.js seed` inherits that environment.
3. When the process exits, your interactive shell is unchanged (unless you previously `export`ed the variable).

Equivalents:

```bash
# persistent for the current shell session
export ORTO_HINDSIGHT_API_KEY=your-real-key
node dist/cli.js seed

# flag instead of env
node dist/cli.js seed --api-key your-real-key

# dry-run never needs a key
node dist/cli.js seed --dry-run
```

If Hindsight returns `401`/`403`, the CLI hints that an API key may be required.

## Scanner: what counts as durable

Conservative first pass looks for:

- `README.md`
- Root `STRATEGY.md` and `VISION.md` (the project vision). The extractor keeps every section of these two files unless its heading is noise (changelog, install, and the like), because a vision states its rules with words such as "never", "refused", and "opt-in" that section scoring does not count.
- Markdown under `docs/`, `doc/`, `documentation/`
- ADR paths (`adr/`, `docs/adr/`, `docs/decisions/`, root `ADR*.md`, etc.)

`AGENTS.md` is **not** scanned for seed or store. It is agent harness wiring (integration emission via `orto mcp --write-agents`), not bank seed material.

Optional `.orto/config.json` `scanner` policy:

- `include`: when non-empty, replaces the default walk. `seed` bootstraps from that set. `store` discovers the same set, and `store.allowlist` still gates which new files are retained.
- `exclude`: globs removed from either the default walk or `include` (directory trees, or draft names such as `**/_*.mdx`).
- `extensions`: suffixes to accept. Default `.md` and `.markdown`. List `.mdx` to treat MDX as a durable source. The extractor drops leading YAML frontmatter before section scoring.

The secrets denylist still wins over `include`.

Ephemeral chat logs, lockfiles, and generated noise are out of scope for seeding.

Sensitive paths are denied before extract/seed (`src/scanner/sensitive.ts`). Full policy and roadmap for ignore files / wizards: [sensitive-data.md](./sensitive-data.md).

Summary:

- `.env`, `.env.*`, credential/secret JSON/YAML, `*.pem` / `*.key`, SSH/AWS/kube dirs
- `secrets/` / `credentials/` trees
- Docs named like `credentials.md`, `api-keys.md`, `secrets.md`

Defense in depth: even if a future scanner widens file types, these paths stay excluded.

## Extractor: how candidates are chosen

The extractor is **heuristic**, not an LLM:

- Splits markdown on `#` / `##` / `###` headings (skips fenced code blocks so shell comments are not treated as headings)
- Drops a leading YAML frontmatter block (`---` ... `---`) before scoring, so MDX collection fields are not retained
- Scores sections with keyword signals (decision, architecture, standard, domain, overview, …)
- Drops noisy headings (install, quick start, contributing, license, changelog, …)
- Keeps **whole** ADR files as single high-value documents
- Attaches provenance: source path, source kind, optional git commit (`git rev-parse HEAD`)

Each candidate gets a stable id used as Hindsight `document_id`, e.g. `orto:README.md#core-principles`. Re-retaining the same id upserts in Hindsight.
When `multiRepoBank` is true, ids are repo-qualified (`orto:<repoKey>:<path>#<section>`) so more than one repository can write the same bank without collisions. Single-repo banks keep the unqualified form.

When `bankRoutes` is set, the seeder resolves each candidate against path globs (and optional heading patterns) before retain.
Mapped-away facts are stamped and skipped for the current bank; unmapped facts stay on `config.bankId`.
`seed --dry-run` prints bank + rule per section. This path does not require Jev.

## Seeder and incremental re-seed

1. Hash each source file (`sha256`).
2. Compare to `.orto/local/seed-manifest.json`.
3. Unchanged sources are skipped unless `--force`.
4. Apply `bankRoutes` (when configured): keep facts for `config.bankId`, skip mapped-away facts.
5. Live seed maps remaining candidates → retain items (`content`, `context`, `document_id`, `timestamp: "unset"`, metadata, tags).
6. On success, rewrite the manifest with new hashes and fact ids.

Synchronous retain (default) prints a clear warning not to close the terminal or press Ctrl+C, then the plan (files, sections, rough duration at ~75s per section), then retains **one item at a time** with `[i/N] percent done <id> (<memories>, <seconds>)` progress and a time-remaining estimate from the running average once the first section completes. Hindsight LLM extraction often takes several seconds per item, so a full first seed can take minutes: that is expected, not a hang.

Use `--async` to submit the batch and have Orto **poll** `GET /v1/default/banks/{bank}/operations/{id}` for Hindsight’s own `progress.processed` / `progress.total` (when the server reports them). Do **not** scrape Docker container logs for progress: that is fragile and environment-specific; the operations API is the supported channel.

### Thin-section check

The local extraction model (`qwen2.5:7b`) sometimes ends its fact list after the first fact, so a multi-rule section is stored as one memory. The shared retain path (`retainPreparedItems`, used by `seed` and `store`; logic in `src/providers/hindsight/thin-documents.ts`) therefore reads each stored document's `memory_unit_count` (`GET /v1/default/banks/{bank}/documents/{document_id}`) once its retain finishes: right after the call in sync mode, after the operations complete in `--async` mode.

- A document is **thin** when it has at most 1 memory and its content has at least 5 prose lines or bullet items (`THIN_MAX_MEMORY_UNITS`, `THIN_MIN_CONTENT_LINES`; headings, fenced code and table rules do not count). Short connected prose, such as a three-sentence Vision section, is below the threshold and is left alone.
- For a thin document Orto `DELETE`s it and retains the exact same item again (synchronously), at most 2 retries (`THIN_MAX_RETRIES`). It never uses Hindsight `reprocess`, `prune`, or tombstones.
- A document still thin after the retries is listed as a gap in the command output, as is any document that ended with 0 memories. If the second store fails after the delete, the id is dropped from the retained set (so the manifest does not record it) and reported.
- A failed memory-count read is reported, not fatal. `--dry-run` never reaches this path.

### Retain progress, prompts, and exit code

`retainPreparedItems` (`src/commands/seed.ts`) owns the shared reporter for `seed` and `store`; the pure formatting and estimate helpers live in `src/providers/hindsight/retain-report.ts`. `--async` reports per section too: operations are polled per file (#138), and the sections of a finished file print together with the file's wait time.

Yes/no questions run only when stdin and stdout are TTYs and `--yes` is not set (`retainDecisions`, `promptYesNo` in `src/utils/prompt.ts`): `Proceed?` after the plan, `Retry the N failed section(s) now?` after the run (only those sections; never after an auth stop), and one more try for thin-section gaps left after the automatic retries. `--yes` and non-TTY runs never prompt and never retry. A final summary lists sections retained, memories created, thin sections re-stored or left as gaps, and failed section ids.

The command exits 1 when any section is still failed, or when retains were attempted and none stored (`retainExitFailed`). Declining the plan is a clean exit.

`--dry-run` still shows what **would** be retained (and what would be skipped as unchanged).

## Store: ongoing selected retain

`seed` bootstraps from a default scan. `store` (`src/commands/store.ts`) is the ongoing follow-up once durable project `.md` already exists on disk: an operator picks which files to retain, previewed first. It never reimplements retain: it filters `prepareSeed`'s discovered sources down to a selected subset (`only: Set<relativePath>`) and calls the same `retainPreparedItems` loop `seed` uses (extracted into `src/commands/seed.ts` and shared), then writes the same `.orto/local/seed-manifest.json`.

Flow: `store` resolves the project root (refusing a disposable git worktree via `src/project/worktree.ts`, walking out to the durable clone via `src/project/registry.ts` when possible), reads `store.allowlist` from `.orto/config.json`, scans with `src/scanner/durable-sources.ts`, and classifies each result into five buckets against the allowlist and the seed manifest's content hashes:

- **known**: allowlisted and found on disk (changed + unchanged)
- **new**: found on disk but not yet allowlisted (never stored implicitly)
- **changed**: known, content hash differs from the manifest
- **unchanged**: known, content hash matches (skipped)
- **no candidates**: known, no manifest entry, and extraction yields no candidates (skipped; such files never get a manifest entry, so they would otherwise be listed as changed every run)

The manifest `contentHash` is the sha256 of the file's raw UTF-8 content (`src/extractor/hash.ts`), so a file reports as changed only when its bytes differ from what was last stored. A hash that matches neither the current file nor `HEAD` means the file was stored from an older (or uncommitted) version.

`--files` and `--add-files` both persist onto `store.allowlist`; `--add-files` never retains. `--yes` stores changed known files only, prints skipped new files, and skips the plan confirmation and every retry prompt. Interactively (TTY, no `--yes`/`--files`), `store` multi-selects new files via `src/utils/prompt.ts`'s `promptMultiSelect`, and always includes changed known files by default. `src/scanner/store-policy.ts` adds a stricter denylist on top of `sensitive.ts`: non-markdown paths, paths outside the project root, `.backpass/`, and Firstmate's `.stow-archive.md` / `.stow-notes.md` disk-pref files (allowed only via explicit `--files`).

## Audit: prune/refresh plan

`orto audit --judge jev` (`src/commands/audit.ts`) proposes keep / refresh / supersede / archive / delete-candidate for retained bank documents and mental models without mutating the bank.

Flow:

1. List mental models via `HindsightClient.listAllMentalModels` (preferred within `--limit`), recall recent observation summaries per source query, and run `judgeMentalModelFreshness`.
2. List bank documents via `HindsightClient.listAllDocuments` for any remaining `--limit` budget.
3. Build per-document state in `src/seeder/audit-plan.ts` from the local file, retained-sources cache, or a stub when the path is gone.
4. `judgeAuditItem` asks `still_supported_by_repo`, `superseded`, and `action` once per document id.
5. `--dry-run` prints the table only. Live runs write `.orto/local/audit-plan.json`.
6. Apply is a separate command (not this issue).

Details: [orto-cli-commands.md](./orto-cli-commands.md#orto-audit).

## Prune: bank hygiene

`seed` and `store` only add or upsert.
`orto prune` (`src/commands/prune.ts`) removes bank documents that are no longer backed by durable sources, or that the operator names explicitly.

Flow:

1. List bank documents via `HindsightClient.listAllDocuments` (`GET .../documents`, paginated).
2. Build a plan in `src/seeder/prune-plan.ts`: path-gone, section-gone, or explicit (`--source` / `--document-id`).
3. `--dry-run` prints groups only (list is read-only; no deletes, no tombstones).
4. TTY multi-select + confirm, or non-interactive `--document-id` / `--source` with `--yes`.
5. `DELETE .../documents/{documentId}` for each selected id; write `.orto/local/tombstones.json`.
6. Later `prepareSeed` skips tombstoned unchanged facts; `--force` or a content hash change can retain again.

Day-to-day order: retain (`store` / `seed`), then prune.
`orto prune --apply --plan .orto/local/audit-plan.json` applies a prior `orto audit` plan (refresh / archive / supersede; deletes need `--allow-delete`).
Details: [orto-cli-commands.md](./orto-cli-commands.md#orto-prune).

## Hindsight integration

| Concern | Implementation |
|---------|----------------|
| Bank template | `src/providers/hindsight/template.ts` → `.orto/hindsight/bank-template.json` |
| Retain API | `POST {baseUrl}/v1/default/banks/{bankId}/memories` |
| List documents | `GET {baseUrl}/v1/default/banks/{bankId}/documents` |
| Delete document | `DELETE {baseUrl}/v1/default/banks/{bankId}/documents/{documentId}` |
| Client | `src/providers/hindsight/client.ts` |
| Timeless docs | `timestamp: "unset"` so reference docs are not treated as events |

Import the generated template into Hindsight (Control Plane or import API) before or alongside seeding so mission/directives match the project.

## Local Docker helper

`orto docker` wraps the official Hindsight image (`ghcr.io/vectorize-io/hindsight:latest` for `up`; **pinned tags** for `upgrade`):

| Action | Behavior |
|--------|----------|
| `print` (default) | Print the `docker run` command (no execute) |
| `up` / `start` | Start detached container (`--dry-run` to preview) |
| `down` / `stop` | `docker rm -f` the container |
| `status` | Show container status + API/UI URLs |
| `upgrade --to <ver>` | Back up all banks, recreate container on the same volume with preserved env, validate `/version` + fact counts |

Defaults: container `hindsight`, API `8888`, UI `9999`, volume `hindsight-data`. Resolution for container/volume: `--name` → `docker` in `.orto/config.json` → those defaults. One container is a Hindsight **server** that can host many banks: do not treat container name as the bank id. LLM key from `--llm-api-key` or `OPENAI_API_KEY` / `HINDSIGHT_API_LLM_API_KEY`. Optional `--api-key` enables tenant auth (`HINDSIGHT_API_TENANT_API_KEY` + matching CP dataplane key).

`upgrade` is a different operation from `up`: it inspects the running container, never deletes the data volume, and refuses `:latest`. See [hindsight-upgrade.md](./hindsight-upgrade.md).

## Agent integration (MCP)

`src/integration/` emits bank-scoped MCP URLs: `{baseUrl}/mcp/{bankId}/` for the project bank and each `sharedBanks` entry (shared banks are recall/reflect only from the consuming project).

| Command | Behavior |
|---------|----------|
| `orto mcp` | Print Cursor, Claude Code, Claude Desktop, Roo, Codex, Pi, Kiro snippets |
| `orto mcp --write` | Merge `.cursor/mcp.json` |
| `orto mcp --write-roo` / `--write-kiro` | Project Roo / Kiro MCP JSON |
| `orto mcp --write-agents` | Idempotent AGENTS.md section (HTML comment markers) |
| `orto mcp --write-cursor-rules` | `.cursor/rules/hindsight-bank.mdc` (`alwaysApply`) |
| `orto mcp --harness firstmate --write-firstmate` | Install Firstmate's on-demand `project-bank` skill under `$FM_HOME/.agents/skills/project-bank/` and record this project's bank in `$FM_HOME/.orto/projects.json` (prints install steps when `$FM_HOME` is unset; never writes into this repo) |
| `orto mcp --harness grok` / `--write-grok` | Planned: project `.grok/config.toml` with streamable HTTP ([#163](https://github.com/zanuka/orto/issues/163)). Until then, operators use `grok mcp add --transport http` (see README Grok Build) |
| `--dry-run` | Preview writes without mutating |
| `--include-auth` | Add Authorization headers (env placeholders on write) |

Harness filter: `--harness cursor,claude-code`.

`src/project/registry.ts` owns the captain-home registry (`$FM_HOME/.orto/projects.json`, fallback `~/.orto/projects.json`): the same file `store` reads to walk out of a disposable worktree to its durable clone. `src/integration/project-bank-skill.ts` owns the skill content and the write; a checked-in copy for manual install lives at [docs/firstmate/project-bank/SKILL.md](./firstmate/project-bank/SKILL.md).

## Development tips

```bash
pnpm install
pnpm build          # tsup → dist/cli.js
pnpm test           # vitest
pnpm typecheck      # tsc --noEmit
node dist/cli.js --help
```

- Prefer unit tests for pure modules (extractor, template, client with mocked `fetch`).
- Errors should tell the user the next concrete action (`OrtoError` + hint).
- Support `--dry-run` on mutating / network commands.
- Strict TypeScript; avoid `any`.

## Current gaps (intentional)

- Extraction is conservative keyword heuristics, not ML
- Single provider path: Hindsight first
- Single bank per project config (multi-bank CLI is later; one Docker server can already host many banks)
- Optional Jev judgment layer (Phase 7): seed relevance gate, knowledge-kind taxonomy, the contradiction check, the secret / personal-data second pass, and citation support are shipped. Prune annotation is not wired yet
- External durable sources: `orto import` ([#107](https://github.com/zanuka/orto/issues/107)), prune page-gone / archived / moved ([#108](https://github.com/zanuka/orto/issues/108)), and free-path content secret scan before seed/store retain ([#109](https://github.com/zanuka/orto/issues/109)) ship. Unreachable MCP reads are warnings, never delete candidates. Default path stays git-only until `externalSources` is configured. See [external sources](./external-sources.md).

## Related docs

- [README](../README.md): product overview and quick start
- [Developer workflow](./dev-workflow.md): build, first seed, re-seed, retain vs consolidation
- [Developer testing](./dev-testing.md): end-user command sequence and E2E regression checklist
- [Team sharing](./team-sharing.md): deployment profiles and team bootstrap (user guide)
- [Phase 4 dogfood gaps](./phase-4-dogfood-gaps.md): Strumentario multi-repo / template apply / shareable config lessons
- [Phase 5 dogfood gaps](./phase-5-dogfood-gaps.md): zanuka-web `store` ops path; bank-doc list/delete parity
- [Sensitive data](./sensitive-data.md): allowlist/denylist so secrets and noise stay out of banks
- [Coding-agent bridge](./coding-agent-bridge.md): prompt-only store handoff and queue-until-quiet
- [External sources](./external-sources.md): MCP-backed Notion / Confluence / Google Docs import path (#106 explore, #107 `orto import`)
- [AGENTS.md](../AGENTS.md): principles for humans and agents
- [ROADMAP.md](../ROADMAP.md): phased plan
- [CONTRIBUTING.md](../CONTRIBUTING.md): PR / setup conventions
- [Hindsight retain docs](https://hindsight.vectorize.io/developer/api/retain)
- [Hindsight bank templates](https://hindsight.vectorize.io/developer/api/bank-templates)
