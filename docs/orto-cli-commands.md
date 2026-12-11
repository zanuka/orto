# Orto CLI commands

Reference for the `orto` command surface.
Flags and behavior match `src/cli.ts`.
Run `orto --help` or `orto <command> --help` for the live list.

Related: [README](../README.md), [CLI architecture](./cli-architecture.md), [developer workflow](./dev-workflow.md), [sync strategy](./orto-sync-strategy.md).

---

## Happy path

```bash
orto init
orto configure
orto bank apply --dry-run
orto bank apply
orto seed --dry-run
orto seed
orto store --dry-run
orto store --yes
orto audit --judge jev --dry-run
orto prune --dry-run
orto share --profile local
orto mcp --write --write-agents --write-cursor-rules --include-auth
```

### Day-to-day bank hygiene

Prefer **retain, then prune**:

1. Edit durable docs (if needed).
2. `orto store --dry-run`, then `orto store` (or `seed` when bootstrapping).
3. `orto prune --dry-run`, then prune what is still orphaned.

`store` and `seed` only add or upsert.
They do not remove old `document_id`s.
Pruning after retain means candidates are “still stale relative to today’s extract.”
Pruning first can delete an id you were about to bring back on the next retain (for example a restored heading).

Local Hindsight (optional Docker helper):

```bash
orto docker print
orto docker up
orto docker status
orto docker upgrade --to <version> --dry-run
orto docker down
```

Mutating or network commands support `--dry-run` where practical.
`seed --dry-run` previews candidates and does not retain or write the seed manifest.
With `--judge jev` it may recall up to 5 observation summaries and preview extracted facts (both read-only).
Without that flag it does not call Hindsight.
`prune --dry-run` lists bank candidates (read-only list) and never deletes or writes tombstones.
`audit --judge jev` never mutates the bank; without `--dry-run` it writes `.orto/local/audit-plan.json`.

---

## Global

| Command | Description |
|---------|-------------|
| `orto --help` | Top-level help |
| `orto --version` | Package version |

Hindsight connection (for `seed`, `store`, `audit`, `prune`, `mcp`, `docker upgrade`):

| Source | URL | API key |
|--------|-----|---------|
| CLI flag | `--hindsight-url` | `--api-key` |
| Config | `hindsightBaseUrl` in `.orto/config.json` | (not stored) |
| Env | `ORTO_HINDSIGHT_URL` / `HINDSIGHT_URL` | `ORTO_HINDSIGHT_API_KEY` / `HINDSIGHT_API_KEY` |
| Default | `http://localhost:8888` | none |

Resolve order: CLI flag → config (URL only) → env → default.
Never commit API keys.

---

## `orto init`

Detect the project root and scaffold `.orto/` (config plus layout).

| Flag | Description |
|------|-------------|
| `--dry-run` | Show what would be written without creating files |
| `--force` | Overwrite an existing `.orto/config.json` |
| `--name <name>` | Project name (defaults to directory name) |
| `--bank-id <id>` | Hindsight bank id (defaults to a slug of the project name) |
| `--container-name <name>` | Local Hindsight Docker container name (default: `hindsight`) |
| `-y, --yes` | Accept defaults without interactive prompts |

In a TTY, `init` prompts for bank id and Docker container name unless flags or `--yes` skip prompts.
Bank id is project-specific.
Container name is shared: one Hindsight container can host many banks.

---

## `orto configure`

Generate a Hindsight bank template under `.orto/hindsight/`.
In a TTY, prompts for starter mental models, tagging mode, and refresh policy unless `--yes` or flags skip prompts.

| Flag | Description |
|------|-------------|
| `--dry-run` | Print the template without writing files |
| `--force` | Overwrite an existing bank template |
| `-y, --yes` | Accept starter defaults without interactive prompts |
| `--models <ids>` | Comma-separated starter ids (`project-context`, `architecture-decisions`, `coding-standards`) |
| `--tagging-mode <mode>` | `topic-scoped` (default), `project-wide`, or `custom` |
| `--refresh-policy <policy>` | `differentiated` (default), `auto`, or `manual` |
| `--apply` | Apply the existing (or newly written) template to Hindsight |
| `--hindsight-url <url>` | Override Hindsight base URL when using `--apply` |
| `--api-key <key>` | API key when using `--apply` |
| `--judge <id>` | `off`, `heuristic` (default), or `jev` (scores mission/directives fit and extraction aggressiveness) |
| `--confidence <n>` | Minimum confidence for mission-fit review and extraction choice (default `0.8`) |
| `--strict` | With `--judge jev`, fail on TypeSafe errors instead of falling back |
| `--extraction <mode>` | Operator override: `conservative`, `standard`, or `greedy` (writes `bankTemplate.extraction`) |

With `--judge jev`, configure scores `mission_fit` and `directives_conflict_with_docs` after generating the template.
A low `mission_fit` (0 or 1) at or above `--confidence` prints `review mission before applying` and skips the write unless `-y` / `--yes`.
It also chooses Choice `extraction` from a compact durable-source snapshot and maps it onto `retain_extraction_mode`, then writes `bankTemplate.extraction` in `.orto/config.json`.
`--extraction` or an existing `bankTemplate.extraction` value wins over Jev.
Default configure without `--judge jev` is unchanged unless that config field or `--extraction` is set.
Jev does not author mission or directive prose.

The template holds mission, directives, mental models, and extraction policy.
It is separate from project content retained by `seed`.
Prefer `orto bank apply` when you only want to apply an existing template.
See [mental-models.md](./mental-models.md) (user guide) and [hindsight-mental-models.md](./hindsight-mental-models.md) (design).

---

## `orto bank apply`

Create or update the Hindsight bank from `.orto/hindsight/bank-template.json`.
Idempotent for bank profile/config, directives (matched by name), and declared mental models (matched by stable `id`).

| Flag | Description |
|------|-------------|
| `--dry-run` | Preview apply steps without mutating Hindsight |
| `--hindsight-url <url>` | Override Hindsight base URL |
| `--api-key <key>` | Hindsight API key (required for Cloud) |

Mental-model create may start an async reflect; refresh again after `seed` if the bank was empty.

---

## `orto share`

Generate or validate a deployment profile share artifact (`.orto/share.json`).
Portable project identity stays in `config.json`; host strategy lives in the share profile (no secrets).

| Flag | Description |
|------|-------------|
| `--profile <name>` | `local`, `lan`, `vpn`, `public`, or `hindsight-cloud` |
| `--base-url <url>` | Non-secret base URL (required for `lan` / `vpn` / `public`) |
| `--mcp-auth <mode>` | Cloud MCP mode: `api-key` (default) or `oauth` |
| `--audience <level>` | Optional bank audience override (`private`, `shared_limited`, `teamspace`, `lan`, `vpn`, `org`, `public`). Defaults from the profile |
| `--validate` | Validate the active profile without writing |
| `--dry-run` | Preview `share.json` / `deploymentProfile` updates |
| `--judge jev` | Before `public` or `hindsight-cloud`, run the share safety gate. Orto refuses the write when the docs cannot pass `public_ok` |
| `--confidence <n>` | Minimum confidence for that gate (default 0.8) |

Prints security defaults, trade-offs, and the resolved bank audience for the chosen profile.
`share.json` records that audience so import/seed/store can refuse narrower sources.
Without `--judge`, share keeps those Phase 4 checks only.
The audience guard runs on the free path and composes with `--judge jev` share safety.
Cloud skips local Docker; see [hindsight-cloud.md](./hindsight-cloud.md).
See [share safety](./jev.md#share-safety).

---

## `orto docs list`

Thin bank inventory helper for scripts when `prune --dry-run` grouping is too heavy.
Delete remains on `orto prune --document-id <id> --yes`.

| Flag | Description |
|------|-------------|
| `--json` | Machine-readable JSON |
| `--limit <n>` | Cap printed rows (API still pages) |
| `--hindsight-url <url>` | Override Hindsight base URL |
| `--api-key <key>` | Hindsight API key |

---

## `orto seed`

Scan durable sources, extract high-signal candidates, and retain them into the configured bank.

| Flag | Description |
|------|-------------|
| `--dry-run` | Preview candidates without retaining or writing the seed manifest. With `--judge jev`, may recall up to 5 observation summaries and preview extracted facts (both read-only). Prints audience comparisons and `bankRoutes` (bank + rule per section) when present |
| `--force` | Send current candidates even when source hashes match. Hindsight may reuse existing extraction for identical text. |
| `--refresh-mental-models` | After retain, refresh declared mental models (opt-in; may overlap `refresh_after_consolidation`) |
| `--allow-narrower-audience` | Allow retain when a source or private repo is narrower than the bank audience |
| `--repo-visibility <level>` | Override detected repo visibility (`private`, `internal`, `public`, `unknown`) |
| `--hindsight-url <url>` | Override Hindsight base URL |
| `--api-key <key>` | Hindsight API key (or set env vars above) |
| `--async` | Submit retain asynchronously to Hindsight |
| `-y, --yes` | Skip the plan confirmation and every yes/no prompt; never retries failed sections |
| `--judge <id>` | `off`, `heuristic` (default), or `jev` (hosted TypeSafe, optional; needs `ORTO_TYPESAFE_API_KEY`) |
| `--confidence <n>` | Minimum confidence to apply a Jev decision (default `0.8`; see [jev.md](./jev.md)) |
| `--budget <n>` | With `--judge jev`, retain the top N ranked candidates this run. The rest stay pending. Dry-run prints the queue and a cutoff |
| `--strict` | With `--judge jev`, fail on TypeSafe errors instead of falling back to heuristics |

`--judge jev` runs the relevance gate once per section (`orto:<path>#<section>`).
The dry-run prints `document_id`, path, heading, decisions, score, confidence, knowledge kind, probabilities, retain-tags / bank-tags, relation, and heuristic-vs-jev.
Confident `layer` / `domain` / `stability` Choices compose into retain tags (see [retain-tags.md](./retain-tags.md)).
It does not retain.
`--budget N` prints that retain queue in priority order and marks the cutoff.
Only the top N are retained on a live seed.
The rest stay pending in the seed manifest.
With `--judge jev` it may recall up to 5 observation summaries and preview extracted facts (both read-only).
One file can mix retain and skip.
Headings the heuristic would drop are judged only when this flag is on.
A confident reject is left out of retain.
That includes a confident `noise` kind and a confident `style_pref` (personal taste stays out of the company bank).
A score or kind below `--confidence` is listed as review and is not retained.
`contains_secret` and `contains_pii` run on the same call.
A high score means unsafe.
A confident secret is skipped, and the stderr warning names the path without printing the secret.
A confident personal-data answer is skipped.
A mid-range score stays in review and is not retained.
An `sk-` token or PEM block in an otherwise seedable ADR is skipped before the TypeSafe call.
After that gate, Hindsight previews the facts it would extract from each section still going to be retained.
One Jev call covers every fact from that section.
A high-confidence `unsupported` answer is not retained.
A quote of the section is kept.
Retain sends the kept fact text.
If the preview returns no facts, or the preview fails, the section is retained as written.
Retained sections receive the stable tags for that kind (`knowledge:<kind>`).
A confident `supersedes` or `contradicts` relation keeps that one retain and records the old observation id.
`supports`, `extends`, and `unrelated` do not add another retain item.
The old observation is not deleted.
`document_id` stays `orto:<path>#<section>` for single-repo banks.
When `multiRepoBank` is true, ids are `orto:<repoKey>:<path>#<section>` (see [configs](./orto-configs.md#multi-repo-banks)).
Omit the flag to keep heuristics only.
Incremental state lives in `.orto/local/seed-manifest.json` (gitignored).
Stable `document_id`s upsert on re-seed.
When `.orto/config.json` has `scanner.include`, that glob set replaces the default README / docs / ADR walk for this command and for `store`. `scanner.exclude` and `scanner.extensions` apply either way. Omit `scanner` to keep the default. Secrets paths stay denied.
See [sync strategy](./orto-sync-strategy.md) and [knowledge-base configs](./orto-configs.md).

---

## `orto mental-model`

Post-seed lifecycle for Hindsight mental models on the configured bank.

| Subcommand | Description |
|------------|-------------|
| `list` | List models (`--detail metadata\|content\|full`) |
| `get <id>` | Fetch one model |
| `create` | Create with `--name` and `--source-query` (optional `--id`, tags, trigger) |
| `update <id>` | Patch name, query, tags, trigger |
| `refresh [id]` | Refresh one id, or `--all` declared template models |
| `clear <id>` | Clear content so the next refresh is a full re-synthesis |
| `tags` | List tags (`--source memories\|mental_models`) |
| `propose` | With `--judge jev`, print standing catalog question proposals; optional `--apply` creates selected models |

```bash
orto mental-model propose --judge jev
orto mental-model propose --judge jev --apply
orto mental-model propose --judge jev --apply --yes
orto mental-model propose --judge jev --apply --ids module-boundaries,domain-invariants
orto mental-model propose --judge jev --apply --dry-run --yes
```

`propose` scores a curated catalog (`should_propose`) against a compact repo snapshot, skips ids already in the bank template, and prints `{ title, source_query, kind, confidence }` rows.
Without `--apply`, nothing is created in Hindsight.
With `--apply` in a TTY, multi-select the proposals to create (same line-based picker as `store` / `prune`).
`--yes` creates every confident proposal; `--ids` creates an explicit subset.
Created models get catalog tags (`knowledge:<kind>`) and are written into `bank-template.json` unless `--no-save-template`.
Missing `ORTO_TYPESAFE_API_KEY` with `--judge jev` is a hard error.
`--apply` also needs a Hindsight API key when the connection requires one.

Mutating paths support `--dry-run`. Refresh dry-run uses Hindsight `dry-run-refresh` when available.
`--save-template` writes create/update declarations back into `bank-template.json`.
See [mental-models.md](./mental-models.md).

---

## `orto store`

Retain operator-selected durable markdown into the configured bank, on an ongoing basis after durable project docs already exist on disk. `seed` bootstraps from the scanner set (default walk, or `scanner.include` when set); `store` is the incremental follow-up: preview first, and new files are never stored implicitly. It reuses `seed`'s retain path exactly (same `document_id` upserts, same seed manifest, same client, auth, and progress reporting): no second retain implementation.

| Flag | Description |
|------|-------------|
| `--dry-run` | Print `known` / `new` / `changed` / `unchanged` bucket counts (zeros explicit) and suggested next commands; no API calls |
| `--force` | Resend candidates from the selected sources even when their hashes match. This does not guarantee re-extraction by Hindsight. |
| `--async` | Submit retain asynchronously to Hindsight |
| `-y, --yes` | Store changed known files only; print and skip new files rather than adopting them. Also answers yes to the plan confirmation and skips every retry prompt |
| `--files <list>` | Comma-separated paths to store exactly (must pass the scanner/denylist); persists them onto `store.allowlist` |
| `--add-files <list>` | Comma-separated paths to add to `store.allowlist` only; never retains |
| `--propose-adopt` | With `--judge jev`, print new durable files that belong on the allowlist. Does not retain or change the allowlist |
| `--apply` | With `--propose-adopt`, write the proposed paths onto `store.allowlist`. Does not retain |
| `--project <path>` | Project root (default: cwd, walking out of a disposable git worktree to the durable clone) |
| `--hindsight-url <url>` | Override Hindsight base URL |
| `--api-key <key>` | Hindsight API key (or set env vars above) |
| `--judge <id>` | `off`, `heuristic` (default), or `jev` (hosted TypeSafe, optional) |
| `--confidence <n>` | Minimum confidence to apply a Jev decision (default `0.8`) |
| `--strict` | With `--judge jev`, fail on TypeSafe errors instead of falling back to heuristics |

### Progress, prompts, and exit code (`store` and `seed`)

Before retaining, the plan lists the files and sections to retain and a rough duration (about 75s per section, assuming a local extraction model). Each section then prints `[n/total] pct done <document_id> (<memories> memories, <seconds>s)`, with `~<time> left` from the running average once the first section completes. `--async` prints the same lines per section, with the seconds measured per file (one operation per file). A closing summary lists sections retained, memories created, thin sections re-stored or left as gaps, and failed sections by id.

When stdin and stdout are both TTYs and `--yes` is not set, three yes/no questions are asked (answer `y` or `n`; blank means no):

- `Proceed? [y/N]` after the plan, before any retain call
- `Retry the N failed section(s) now? [y/N]` after the run, retrying only the failed sections
- `N thin section(s) are still stored as a single memory. Try them once more? [y/N]` when gaps remain after the automatic retries

Without a TTY, or with `--yes`, nothing is asked and nothing is retried automatically. The command exits non-zero when any section is still failed at the end, or when retains were attempted and none were stored. Declining the plan is not a failure.

Selection when neither `--yes` nor `--files` is given: in an interactive terminal, `store` prompts a multi-select over new files (changed known files are included by default); otherwise it behaves like `--yes` and never silently adopts new files.

`--propose-adopt --judge jev` does not use that selection.
It prints new durable files Jev would add to the allowlist.
A dependency readme and other non-durable markdown are not proposed.
`--apply` writes the proposed paths and does not retain.
`--dry-run` with `--apply` prints the paths and does not write the allowlist.

`--judge jev` on a normal store also runs the edit durability gate on changed allowlisted files.
A wording-only edit skips retain and still updates the content hash so the same change does not loop.
A temporary workaround stays in review and is not retained.
A real claim change re-retains.
Without `--judge jev`, store is unchanged.

The allowlist is `store.allowlist` in `.orto/config.json` (version-controlled). The first `store` after a `seed` bootstraps it from `.orto/local/seed-manifest.json`'s sources, so already-seeded files read as known, not new. Content hashes for incremental skip live in the same seed manifest `store` reuses.

`store` refuses to run from a disposable git worktree (detected via `git rev-parse --git-dir` vs. `--git-common-dir`, not path naming): it only operates on the durable clone that owns `.orto/`. From a worktree it resolves the durable clone through the captain-home registry (`$FM_HOME/.orto/projects.json`, fallback `~/.orto/projects.json`, installed by `orto mcp --harness firstmate --write-firstmate`), or via an explicit `--project <durable-clone-path>`.

Denylist (in addition to the seed scanner's secrets/credentials rules): `.stow-archive.md`, `.stow-notes.md` unless passed explicitly via `--files`, `.backpass/` paths, files that are not `.md`, `.markdown`, or `.mdx`, paths the scanner did not select, and any path outside the project root. `--files` of an MDX case study works once `scanner.include` and `scanner.extensions` select it.

---

## `orto status`

Print a bounded bank drift line. Nothing is written, deleted, or retained.

```bash
orto status
orto status --dry-run
orto status --sample 20 --judge jev
```

The line is `Drift: supported/sampled supported (percent) as of YYYY-MM-DD`.
The default sample is 20 memories. The maximum is 50.
Status asks Hindsight for one document page of that size.
With the judge off, a memory is supported when its source file is still in the repo.
With `--judge jev`, a memory is supported when `still_supported_by_repo` is confidently yes.
`--dry-run` prints the same line and still writes nothing.

| Flag | Description |
|------|-------------|
| `--dry-run` | Print the drift line without writing files |
| `--sample <n>` | Memories to sample (default 20, maximum 50) |
| `--judge jev` | Score the sample with `still_supported_by_repo` |
| `--confidence <n>` | Minimum confidence for that score (default 0.8) |
| `--hindsight-url <url>` | Override Hindsight base URL |
| `--api-key <key>` | Hindsight API key |

`orto audit` prints the same drift line for the document sample it judged.

---

## `orto audit`

Write a read-only prune/refresh plan for retained bank documents with `--judge jev`.
Lists documents from Hindsight, builds a small state object per id (text, source-still-exists, optional file excerpt, bank mission), and asks Jev once per item.
Never deletes, retains, or otherwise mutates the bank.

```bash
orto audit --judge jev --dry-run
orto audit --judge jev
orto audit --judge jev --limit 20
```

Each plan row has `id`, `action`, `confidence`, and a structured `reason` built from the answers (`still_supported_by_repo`, `superseded`, `action`).
Mental models are judged first with freshness questions (`leave` / `refresh` / `retarget_query` / `archive`).
`refresh` becomes `refresh_mental_model` and never proposes delete.
`retarget_query` is review-only and does not rewrite the source query.
Layer-specific aging then biases document (and other) actions (for example archive when a document source is gone; prefer `refresh_mental_model` over delete for mental models).
Actions are `keep`, `refresh_mental_model`, `supersede`, `archive`, or `delete_candidate`.
Live runs write `.orto/local/audit-plan.json` (gitignored) and print the same table on stdout.
The summary line is `Drift: supported/sampled supported (percent) as of YYYY-MM-DD` for the document sample (default 20, maximum 50).
That sample is also stored on the plan as `drift`.
`--dry-run` prints the table only.
Missing `ORTO_TYPESAFE_API_KEY` with `--judge jev` is a hard error.
Apply with `orto prune --apply --plan .orto/local/audit-plan.json` ([JEV-17](https://github.com/zanuka/orto/issues/52)); this command only plans.

| Flag | Description |
|------|-------------|
| `--dry-run` | Print the plan table without writing `.orto/local/audit-plan.json` |
| `--limit <n>` | Maximum bank documents to judge this run |
| `--hindsight-url <url>` | Override Hindsight base URL |
| `--api-key <key>` | Hindsight API key (or set env vars above) |
| `--judge <id>` | Requires `jev` for this command |
| `--confidence <n>` | Minimum confidence to trust the action choice (default `0.8`) |
| `--strict` | With `--judge jev`, fail on TypeSafe errors instead of falling back to heuristics |

---

## `orto prune`

Remove bank documents that are no longer backed by durable sources, or that you name explicitly.
`seed` and `store` only add or upsert, so a deleted doc, a renamed path, or a removed section stays in the bank until you prune.

For day-to-day use, retain first (`store` or `seed`), then prune.
See [Day-to-day bank hygiene](#day-to-day-bank-hygiene).

```bash
orto store --dry-run
orto store --yes
orto prune --dry-run
orto prune
orto prune --document-id 'docs/dev/foo.md' --yes
orto prune --source docs/dev/foo.md --yes
orto prune --document-id 'orto:docs/dev/foo.md#some-section' --yes
```

### Candidate groups (v1)

| Group | Meaning |
|-------|---------|
| Source path gone | Bank doc / section whose source file is no longer on disk |
| Section gone | Source still exists, but extraction no longer emits that `orto:<path>#<section>` id (or `orto:<repoKey>:<path>#<section>` when multi-repo) |
| External page gone | Adopted external page returns gone / 404 through MCP |
| External page archived | Adopted external page is archived through MCP |
| External page moved | Adopted external page moved to a new URL for the same page id |
| Explicit | `--source` / `--document-id` supplied by the operator |

Legacy bare path ids (for example `docs/foo.md`) that still exist on disk are **not** auto-candidates.
Use `--document-id` or `--source` to retire them after section coverage.
Do not treat all `orto:` ids as stale merely because they are not bare paths.
When `multiRepoBank` is true, path-gone and section-gone only consider documents for this project's `repoKey`.
Ids from another repo (or unqualified legacy ids) are never auto-selected.

External page groups re-check `externalSources.allowlist` through the same MCP read path as `orto import`.
Unreachable MCP / auth failures are printed as warnings and are never delete candidates.
`orto status` counts memories from those snapshot paths as supported only when the remote page still resolves (`ok`).

### Safety

- `--dry-run` lists groups with stable `document_id`s and provenance. It may call Hindsight list APIs and MCP reads for adopted external pages. It never deletes or writes tombstones.
- Non-interactive runs require `--source` or `--document-id` plus `--yes`.
- TTY runs multi-select candidates, then confirm before delete.
- Apply deletes the chosen documents (and linked memories) via Hindsight `DELETE .../documents/{document_id}`.
- Apply writes `.orto/local/tombstones.json` so an unchanged source is not re-retained on the next `seed` or `store`.
- A later edit, or `--force` on `seed` / `store`, can retain again (and clears matching tombstones after a successful retain).
- Mental-model refresh may be recommended in the output. It is a separate confirmation (not auto-run).
- For still-on-disk claims that may be outdated or superseded, run `orto audit --judge jev` first. Path-gone and section-gone prune groups work with no TypeSafe key.

### Apply an audit plan

```bash
orto prune --plan .orto/local/audit-plan.json
orto prune --apply --plan .orto/local/audit-plan.json
orto prune --apply --plan .orto/local/audit-plan.json --allow-delete
```

Without `--apply`, prune prints a preview and mutates nothing.
With `--apply`, high-confidence allowed actions run: mental-model refresh, local archive tombstones, and supersede provenance.
`delete_candidate` (and supersede deletes) require `--allow-delete`.
Stale plans (ids missing from the current bank) are refused.
Re-applying the same plan is idempotent.

| Flag | Description |
|------|-------------|
| `--dry-run` | Print the groups. Do not delete. |
| `--source <path>` | Limit the selection to bank documents for this repo path |
| `--document-id <id>` | Limit the selection to this Hindsight `document_id` |
| `-y, --yes` | Apply an explicit `--source` or `--document-id` selection without a second prompt. Refused when nothing is selected. |
| `--plan <path>` | Preview or apply an audit plan (default `.orto/local/audit-plan.json` when used with `--apply`) |
| `--apply` | With `--plan`, execute high-confidence allowed audit actions |
| `--allow-delete` | With `--plan --apply`, allow `delete_candidate` deletes |
| `--hindsight-url <url>` | Override Hindsight base URL |
| `--api-key <key>` | Hindsight API key (or set env vars above) |
| `--judge <id>` | `off`, `heuristic` (default), or `jev` (hosted TypeSafe, optional) |
| `--confidence <n>` | Minimum confidence to apply a Jev decision (default `0.8`) |
| `--strict` | With `--judge jev`, fail on TypeSafe errors instead of falling back to heuristics |

### Retiring a custom seeder

When a project still has a legacy path-id seeder alongside Orto section ids:

1. Keep day-to-day retain on `orto store` (allowlist-gated).
2. After store covers the current sections, run `orto prune --dry-run` and review path-gone / section-gone / page-gone groups.
3. Retire stale path ids **per file** with `--document-id` or `--source` plus `--yes` after section coverage and a recall smoke check.
4. Do not mass-wipe path ids, and do not prune with a `orto:` prefix as if those ids were bare paths on disk.

`orto docs list` covers flat inventory for scripts. Explicit prune covers selective delete.

Design (optional Jev annotation later): [Jev integration](./jev-integration.md).
Tracked in [Phase 5 dogfood gaps](./phase-5-dogfood-gaps.md).

---

## `orto import`

Fetch an allowlisted external page through the operator's existing MCP server and write a Markdown snapshot into the repo.
Import never retains into the bank.
Review the snapshot in a normal PR, then adopt it with `orto store --add-files` (or `store.allowlist`) before `seed` / `store`.

Default path stays git-only until `externalSources` is configured in `.orto/config.json`.
Put only MCP server names there; credentials stay in the harness MCP config (`.cursor/mcp.json` or `ORTO_MCP_CONFIG`).

```bash
orto import https://www.notion.so/... --add --to docs/external/architecture.md --dry-run
orto import https://www.notion.so/... --add --to docs/external/architecture.md
orto import https://www.notion.so/...
```

| Flag / arg | Description |
|------------|-------------|
| `<urlOrId>` | Page URL, or an `externalSources.allowlist` id such as `ext:notion:...` |
| `--to <path>` | Repo-relative Markdown snapshot path (required with `--add`) |
| `--provider <name>` | `notion`, `confluence`, or `gdocs` when URL detection is ambiguous |
| `--add` | Explicitly adopt the URL onto `externalSources.allowlist`, then import |
| `--force` | Rewrite even when `source_revision` is unchanged |
| `--allow-narrower-audience` | Allow a page whose readers are narrower than the bank audience |
| `--dry-run` | Preview target path, frontmatter, and audience comparison; write nothing (still reads through MCP) |

`--dry-run` prints the audience comparison plus `source_url` / `source_revision` / `imported_at` / `source_audience` and does not write config, the snapshot, or `.orto/local` revision state.
A live import writes frontmatter (`source_url`, `source_revision`, `imported_at`, `source_audience`) above the Markdown body.
A page whose audience is narrower than the bank is refused unless `--allow-narrower-audience` is set.
Unknown page permissions may write a snapshot for review, but seed/store will not auto-retain them.
Re-import with an unchanged revision is a no-op unless `--force`.
Secret-bearing page bodies are refused before write.

Providers today: Notion, Confluence, Google Docs (MCP client adapters in `src/external/`).
`orto prune --dry-run` re-checks adopted pages and lists page-gone / page-archived / page-moved groups.
Unreachable MCP reads are warnings, never delete candidates.
`orto status` counts an external snapshot memory as supported only when the page still resolves.
Secret-bearing page bodies and seed/store sections are refused by the free-path content scan (no judge required).

Full design and config shape: [external sources](./external-sources.md).

---

## `orto mcp`

Emit MCP and agent wiring for the project bank (and any `sharedBanks` it reads).
By default prints snippets.
It does not detect your IDE: use write flags for the files you want.
Default MCP server name is bank-scoped (`hindsight-<bankId>`) so multi-root workspaces can attach multiple banks.
When `config.sharedBanks` is set, emission adds one `hindsight-<bankId>` entry per shared bank beside the project bank.
Shared banks are read-only from this project: rules say recall/reflect only and never suggest `seed` / `store` / MCP-retain into them.
Emission follows the active deployment profile from `orto share` / `config.deploymentProfile`.

| Flag | Description |
|------|-------------|
| `--harness <list>` | Limit output: `cursor`, `claude-code`, `claude-desktop`, `roo`, `codex`, `pi`, `kiro`, `firstmate`, or `all` (comma-separated) |
| `--write` | Write/merge project `.cursor/mcp.json` |
| `--write-roo` | Write/merge project `.roo/mcp.json` |
| `--write-kiro` | Write/merge project `.kiro/settings/mcp.json` |
| `--write-agents` | Upsert an `AGENTS.md` section telling agents to prefer the project bank (and list shared banks as read-only) |
| `--write-cursor-rules` | Write `.cursor/rules/hindsight-bank.mdc` (`alwaysApply: true`) |
| `--write-firstmate` | Install the `project-bank` skill under `$FM_HOME/.agents/skills/project-bank/` and record this project's `bankId` + `hindsightBaseUrl` in `$FM_HOME/.orto/projects.json` (fallback `~/.orto/projects.json`); prints install steps instead of writing when `$FM_HOME` is unset |
| `--dry-run` | Preview bank inventory and snippets without writing; with `--write*` also preview file merges |
| `--force` | Overwrite an existing bank-scoped MCP entry, Cursor rule file, or `project-bank` skill |
| `--hindsight-url <url>` | Override Hindsight base URL for the MCP endpoint |
| `--server-name <name>` | Override the project bank MCP server name (default: `hindsight-<bankId>`; shared banks keep their defaults) |
| `--check` | Probe the project MCP endpoint with resolved auth (never prints secrets) |
| `--include-auth` | Add `Authorization` headers; written files use env placeholders |
| `--api-key <key>` | Include this key literally in printed snippets only; file writes still use env placeholders |

Bank-scoped MCP URL shape: `{base}/mcp/<bankId>/` (Cloud: `https://api.hindsight.vectorize.io/mcp/<bankId>/`).
One URL and server name per wired bank.

Cursor must see `ORTO_HINDSIGHT_API_KEY` / `HINDSIGHT_API_KEY` in the **Cursor process** environment (login shell / desktop env), not only an integrated terminal.
On macOS, a key set only in `.zshrc` may be missing from Dock/Spotlight-launched apps; `launchctl setenv ORTO_HINDSIGHT_API_KEY "$ORTO_HINDSIGHT_API_KEY"` then a full app restart fixes that ([#162](https://github.com/zanuka/orto/issues/162)).
A JSON `401 Invalid API key` from Hindsight can surface in the IDE as `SSE error: Invalid content type, expected "text/event-stream"`.

#### Grok Build (until `orto mcp --write-grok` ships)

Grok CLI / Terminal UI should use native HTTP config ([#163](https://github.com/zanuka/orto/issues/163)):

```bash
grok mcp add --scope project --transport http hindsight \
  "http://localhost:8888/mcp/<bankId>/" \
  --header 'Authorization: Bearer ${ORTO_HINDSIGHT_API_KEY}'

grok --trust mcp doctor hindsight --json
```

Grok Build Agents Window only drives `.cursor/mcp.json` and often SSE-fails on Hindsight URL entries.
Use a **local** `mcp-remote --transport http-only` bridge with auth in `~/.orto/hindsight-mcp-headers` (mode `600`), not a committed project script.
Keep committed `.cursor/mcp.json` as the Cursor URL form from `orto mcp --write`.
Verified recipe and pitfalls: [#163](https://github.com/zanuka/orto/issues/163). Also see README [Grok Build](../README.md#grok-build).

- Prefer `--transport http` / bridge `http-only` for `/mcp/<bankId>/`.
- Grok CLI expands `${ORTO_HINDSIGHT_API_KEY}` (not `${env:ORTO_HINDSIGHT_API_KEY}`).
- Single-quote CLI headers so the shell does not write a literal key into `.grok/config.toml`.
- Keep `.grok/` and `~/.orto/*` secrets out of git.
- Repo-local MCP needs folder trust (`--trust` / `/hooks-trust`, or a UI grant).

`--harness firstmate` still prints a `cd` into the Firstmate home followed by a `claude mcp add --transport http …` command wired to this project's single-bank Hindsight URL. The wiring itself stays captain-only (do not wire scouts or ships) and is never written into this product repo. `--write-firstmate` adds one more write path alongside that: the on-demand `project-bank` skill (see [Firstmate `project-bank` skill](../docs/firstmate/project-bank/SKILL.md)), plus the project-to-bank map Firstmate reads before a crewmate spawn. That skill is on-demand, not an always-on persona, and a crewmate that reads its bank card recalls from Hindsight only: it does not seed or store.

Once wired, agents use Hindsight MCP tools such as `recall` and `reflect`.
Orto does not gate MCP `retain`; generated rules only ask agents not to dump chat or session scratch into the bank.
`--write-agents` / `--write-cursor-rules` ask agents to propose a doc change or an `orto store` proposal, and to prefer `orto seed` / `orto store` for durable knowledge.
`judgeMcpRetain` (`src/judge/mcp-retain.ts`) is an available helper (default deny on fluff; heuristic deny when Jev is off). Nothing in Orto calls it yet.
After `recall`, harnesses that pack context can optionally call `packRecallContext` / `judgeRecallRanked` (`src/judge/recall-rank.ts`) with `rank: true` to drop confident low-relevance passages; default packing stays pass-through so raw MCP `recall` is unchanged.
Harnesses can also call `judgeRecallVerified` (`src/judge/recall-verify.ts`) with `verify: true` or `ORTO_JEV_RECALL_VERIFY=1` to mark superseded recalled claims `stale` when the source excerpt contradicts them; default is off.
To choose which Hindsight tool to call for an agent question, harnesses can call `judgeLookupRoute` (`src/judge/lookup-route.ts`) with `route: true` or `ORTO_JEV_LOOKUP_ROUTE=1` (`mental_model` | `reflect` | `recall`); default MCP tools stay separate and routing stays off.
Any harness can call `judgeNeedsBank` (`src/judge/needs-bank.ts`) with `needsBank: true` or `ORTO_JEV_NEEDS_BANK=1` (Noul `needs_project_bank`, default `--confidence 0.8`) before recall/reflect. `orto mcp` prints those policy notes for Claude Code, Codex, Cursor, Pi, and the other harness snippets. The print path does not call TypeSafe and works with the judge off.
After a PR/merge/task summary, harnesses can call `judgeTaskFollowup` (`src/judge/task-followup.ts`) with `followup: true` or `ORTO_JEV_TASK_FOLLOWUP=1` (Choice `followup`: `retain_to_bank` | `pr_only` | `both`; default `--confidence 0.8`). ADR/standards merges queue `orto store`/`seed`; pure bugfixes stay PR-only. Never MCP-retain from this gate.
Before dispatching multi-agent work, harnesses can call `judgeEscalateDispatch` (`src/judge/escalate-dispatch.ts`) with `dispatch: true` or `ORTO_JEV_ESCALATE_DISPATCH=1` (Noul `needs_captain` + Choice `crewmate` from the distro charter list; default `--confidence 0.8`). Empty charter list → `ask_captain` only; never invent crewmates.
Before seeding a scout/investigation report (typically `data/<id>/report.md`), harnesses can call `judgeScoutSeedability` (`src/judge/scout-seedability.ts`) with `scoutSeed: true` or `ORTO_JEV_SCOUT_SEEDABILITY=1` (`seed` | `skip` | `review`; default `--confidence 0.8`). Durable findings queue `orto store`/`seed`; scratch pads skip. Captains may install TypeSafe's official agent skill from https://docs.typesafe.ai/agent-skill.md (Orto does not wrap that installer).
When two or more company-brain banks are configured, harnesses can call `judgeBankRoute` (`src/judge/bank-route.ts`) with `routeBanks: true` or `ORTO_JEV_BANK_ROUTE=1` (Choice `bank` from those ids plus `current` and `ask`). A single bank never sees that prompt and keeps `in_scope`. A design-token section does not seed the billing bank.
Harnesses can call `judgeDestinationKind` (`src/judge/destination-kind.ts`) with `destinationKind: true` or `ORTO_JEV_DESTINATION_KIND=1`. The choice is the kind of knowledge: institutional stays on Hindsight, a style preference can use Mem0 when configured, and a temporal episode can use Graphiti when configured. An unconfigured provider defaults to Hindsight and warns. `judgeBankRoute` runs only when that route stays on Hindsight.
See the [Hindsight MCP tools](../README.md#hindsight-mcp-tools-any-agent) section in the README, [jev.md](./jev.md#mcp-retain-helper), [recall context packing](./jev.md#recall-context-packing), [recall still-true verification](./jev.md#recall-still-true-verification), [lookup routing](./jev.md#lookup-routing), [needs project bank](./jev.md#needs-project-bank), [task follow-up](./jev.md#task-follow-up-retain-vs-pr-vs-both), [escalate vs dispatch](./jev.md#escalate-vs-dispatch), [scout-report seedability](./jev.md#scout-report-seedability), [Firstmate + TypeSafe skill](./jev.md#firstmate--typesafe-skill), [multi-bank fact routing](./jev.md#multi-bank-fact-routing), and [destination kind](./jev.md#destination-kind).

---

## `orto docker`

Local Hindsight Docker helper.
Actions: `up` / `start`, `down` / `stop`, `status`, `print` (default: `print`).

| Flag | Description |
|------|-------------|
| `--dry-run` | Print the docker command without executing |
| `--name <name>` | Container name (default: `config.docker.containerName`, or `hindsight`) |
| `--api-port <port>` | Host port for Hindsight API (default: `8888`) |
| `--ui-port <port>` | Host port for Control Plane UI (default: `9999`) |
| `--image <image>` | Docker image (default: `ghcr.io/vectorize-io/hindsight:latest`) |
| `--llm-api-key <key>` | LLM provider API key (or `OPENAI_API_KEY` / `HINDSIGHT_API_LLM_API_KEY`) |
| `--llm-provider <name>` | `HINDSIGHT_API_LLM_PROVIDER` (`openai`, `anthropic`, `ollama`, …) |
| `--api-key <key>` | Enable tenant API auth on the container (`HINDSIGHT_API_TENANT_API_KEY`) |
| `--no-pull` | Do not pass `--pull always` |
| `--no-detach` | Run attached (`-it`) instead of `-d` |

`status` looks for the container name in config.
If Hindsight already runs under a different name, pass `--name` or update `docker.containerName`.
Do not run `docker up` if ports `8888` / `9999` are already bound.

---

## `orto docker upgrade`

Upgrade the local Hindsight Docker image to a pinned tag.
Backs up all banks, recreates the container on the same data volume, then verifies `/version` and bank fact counts.

| Flag | Description |
|------|-------------|
| `--to <version>` | Target image tag (required; pinned, e.g. `0.9.2`). `:latest` is refused |
| `--dry-run` | Print backup + pull + recreate plan without mutating |
| `--backup-dir <path>` | Backup directory (default under `~/hindsight-bank-backups/`) |
| `--skip-backup` | Skip backups (dangerous; loud warning; default off) |
| `--force` | Recreate even when `api_version` already matches `--to` |
| `--all-banks` | Back up and validate every bank on the instance (default: on) |
| `--bank <id>` | Emphasize this project bank in backup notes (default: config `bankId`) |
| `-y, --yes` | Skip TTY confirmation prompts |
| `--hindsight-url <url>` | Hindsight base URL |
| `--api-key <key>` | Hindsight API key |
| `--name <name>` | Container name |

Full procedure: [hindsight-upgrade.md](./hindsight-upgrade.md).

---

## See also

- [Sync strategy](./orto-sync-strategy.md): curated retain vs file upload
- [Knowledge-base configs](./orto-configs.md): `.orto/` layout and seed manifest
- [Team sharing](./team-sharing.md): deployment profiles, share artifact, bank apply, multi-repo MCP
- [Sensitive data](./sensitive-data.md): what the scanner denies before retain
- [External sources](./external-sources.md): MCP-backed `orto import` for Notion / Confluence / Google Docs
- [Jev](./jev.md): optional `audit --judge jev` review plan and separate `prune --apply` step
- [Hindsight Cloud](./hindsight-cloud.md): managed hosting instead of local Docker
