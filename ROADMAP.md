# Orto Roadmap

High-level phased plan. This is a living document; priorities will shift based on real usage and feedback as we build in public.

## Phase 0: Foundation (Now)

- [x] Repository created
- [x] README + vision
- [x] Basic project structure and TypeScript CLI skeleton
- [x] MIT license, contributing guidelines, CODE_OF_CONDUCT
- [x] CLI installable on PATH / package publish-ready as `@orto-ai/cli` (`publishConfig`, global link / install docs)
- [ ] First npm publish of `@orto-ai/cli`
- [ ] GitHub project board / issue templates for public development

**Goal:** Clean starting point that makes the vision obvious and invites early feedback.

## Phase 1: Core CLI + Hindsight Bank Config

- [x] `orto init`: detect project root, scaffold `.orto/` config (interactive bank id + Docker container name; flags/`--yes` for non-interactive)
- [x] Bank template generation for Hindsight (mission, directives, extraction settings)
- [x] Sensible defaults for typical full-stack / web projects
- [x] `orto configure`: non-interactive bank setup with `--dry-run` (interactive prompts later)
- [x] Basic validation and dry-run support

**Goal:** A developer can point Orto at a repo and get a ready-to-apply Hindsight bank template in under a minute.

## Phase 2: Knowledge Curation & Seeding

- [x] Project scanner for durable sources (root `README.md`, `STRATEGY.md`, and `VISION.md`, `/docs`, ADRs): conservative first pass; root STRATEGY/VISION keep every section; `AGENTS.md` is integration surface, not seed input
- [x] Optional `scanner.include` / `exclude` / `extensions` in `.orto/config.json` (MDX when listed; secrets denylist still wins; `store.allowlist` stays orthogonal)
- [x] Extraction heuristics that prefer decisions, invariants, and architecture over ephemeral content (YAML frontmatter stripped before section scoring)
- [x] `orto seed --dry-run`: preview extracted candidates with provenance
- [x] `orto seed`: retain high-signal knowledge into the configured Hindsight bank
- [x] Retain UX for `seed` / `store`: plan + rough duration before retain, per-section progress with ETA, closing summary, TTY retry prompts for failed/thin sections, honest non-zero exit when nothing stored or sections still failed (`--yes` / non-TTY never prompt); optional `--async` operation polling ([#140](https://github.com/zanuka/orto/issues/140))
- [x] Incremental / re-seed support (content-hash manifest under `.orto/local/`)
- [x] Simple provenance tracking (source file + commit)

**Goal:** Agents start sessions with real project context instead of an empty bank.

## Phase 3: Local Hosting & Agent Integration

- [x] Docker / local Hindsight helper (`orto docker` or equivalent)
- [x] `orto docker up`: set LLM model, base URL, and a separate reflect model ([#124](https://github.com/zanuka/orto/issues/124))
- [x] `orto docker upgrade --to <version>`: backup all banks, recreate on same volume with preserved env, validate fact counts (pinned tags only)
- [x] MCP endpoint generation for Cursor, Kiro, Claude Code, Roo, Codex, etc.
- [x] `orto mcp`: emit ready-to-paste configs and rules
- [x] Optional updates to `AGENTS.md` / Cursor rules that tell agents to prefer the project bank
- [x] Single-bank focus (multi-bank later)
- [x] `orto store`: operator-selected, ongoing incremental retain once durable project `.md` already exists on disk (preview first; reuses `seed`'s retain path exactly, no second implementation)
- [x] Coding-agent bridge: prompt-only `store --propose-from-paths` handoff, quiet-window deferred store queue under `.orto/local/store-queue.json`, `--queue` / `--drain-queue`, and shared watcher enqueue onto the same queue ([#105](https://github.com/zanuka/orto/issues/105); see [docs/coding-agent-bridge.md](./docs/coding-agent-bridge.md))
- [x] Firstmate dogfood: on-demand `project-bank` skill (`orto mcp --harness firstmate --write-firstmate`) appends a recall-only bank card to the ship brief before a crewmate spawn; crewmates recall, they never seed or store
- [ ] Grok Build harness for `orto mcp`: `--harness grok`, `--write-grok` into project `.grok/config.toml`, streamable HTTP + `${ORTO_HINDSIGHT_API_KEY}` headers, folder-trust / gitignore notes ([#163](https://github.com/zanuka/orto/issues/163); related Cursor GUI env/SSE pitfall [#162](https://github.com/zanuka/orto/issues/162))

**Goal:** End-to-end path from repo → configured bank → agent that actually uses it.

## Phase 4: Bank hygiene (prune)

- [x] `orto prune` (v1): path-gone / section-gone / explicit `--source` or `--document-id`, `--dry-run`, TTY multi-select, non-interactive `--yes` with explicit selection, Hindsight document delete, local `.orto/local/tombstones.json` so unchanged sources are not re-retained on the next `seed` / `store` (`--force` or content change can retain again). Mental-model refresh is recommended in copy only. See [CLI reference](./docs/orto-cli-commands.md#orto-prune).

Optional `--judge jev` annotation on prune (score items still on disk but no longer true) is tracked in [Phase 7](#phase-7-optional-jev-judgment-layer--reliability).

**Goal:** Operators can remove stale bank documents without a full re-seed.

## Phase 5: Team Sharing & Deployment Profiles

**Dogfood targets:**

- [Strumentario](https://github.com/zanuka/strumentario): first external repo to run the full `init` → `configure` → `seed` → `mcp` path on a shared local Hindsight server (same Docker container as the orto bank, distinct `bankId`). Lessons from this pass drive shareable configs and deployment profiles.

- [x] Dogfood: create and seed a Hindsight bank for Strumentario via the Orto CLI (shared container, bank id `strumentario`)
- [x] Capture dogfood gaps (multi-repo DX, bank template apply, shareable config shape) back into this phase: see [docs/phase-4-dogfood-gaps.md](./docs/phase-4-dogfood-gaps.md)
- [x] Dogfood: zanuka-web day-to-day ops document `orto store` (allowlist-gated); no zanuka-web patch attempted
- [x] Capture zanuka-web gaps (prune / list-bank-docs / delete-doc parity; deferred Firstmate `project-bank`) : see [docs/phase-5-dogfood-gaps.md](./docs/phase-5-dogfood-gaps.md)
- [x] Bank document ops parity: thin `orto docs list` inventory helper (JSON optional); delete stays on `prune --document-id --yes`; dogfood archive of Python list/delete helpers after zanuka-web prune pass
- [x] Multi-repo MCP DX: bank-scoped MCP server names (`hindsight-<bankId>`), optional `--server-name`, Cursor auth/env guidance, optional `mcp --check`
- [x] Bank template apply: `configure --apply` and `bank apply` create/update the Hindsight bank from `.orto/hindsight/bank-template.json` (`--dry-run`)
- [x] Shareable knowledgebase configs: portable project identity in `config.json` plus `.orto/share.json` deployment profile (base URL strategy, no secrets in git)
- [x] Deployment profile: **local / LAN**: single machine or trusted network, minimal exposure
- [x] Deployment profile: **VPN**: bank reachable only inside a private network for closed teams
- [x] Deployment profile: **public**: intentionally exposed self-hosted Hindsight when knowledge is meant to be open
- [x] Deployment profile: **hindsight-cloud**: managed [Hindsight Cloud](https://docs.hindsight.vectorize.io/) (`https://api.hindsight.vectorize.io`); API key for seed/apply; bank-scoped MCP and/or OAuth MCP; skip local Docker: see [docs/hindsight-cloud.md](./docs/hindsight-cloud.md)
- [x] Documented security defaults and trade-offs per profile (auth, TLS, network binding, Cloud credits / data residency)
- [x] CLI helpers to generate and validate the chosen profile (`orto share`, with `--dry-run` / `--validate`)
- [x] Profile-aware MCP / harness emission (URLs and server names follow the active deployment profile; Cloud emits `api.hindsight.vectorize.io` + env key placeholders)

**Goal:** A team can publish one durable bank and let agents across the org inherit it: local/self-host by default, [Hindsight Cloud](https://docs.hindsight.vectorize.io/) opt-in, never a forced cloud path.

User guide: [docs/team-sharing.md](./docs/team-sharing.md).

## Phase 6: Mental Models (Hindsight-native curated reflect)

[Hindsight mental models](https://hindsight.vectorize.io/developer/api/mental-models) are **saved reflect responses** checked first during reflect (before observations and raw facts). They are not the same as Mem0’s “mental model” metaphor in [How Mem0 Works](https://docs.mem0.ai/core-concepts/how-it-works): Mem0 stores extracted facts and retrieves them via `search`; it has no first-class curated-summary layer. Closest Mem0 knobs are **custom instructions** / **custom categories** (write-time extraction and labeling), which map more to Orto’s retain mission and tags than to Hindsight mental models.

**Approach (hybrid: not init-only, not docs-only):**

| Layer | What ships | Why |
|-------|------------|-----|
| Defaults in bank template | Already generated in Phase 1 (`project-context`, `architecture-decisions`, `coding-standards`) | Sensible starter pack; applied with Phase 5 `configure --apply` / `bank apply` |
| Post-seed lifecycle CLI | Create / list / refresh / clear with `--dry-run`; stable custom IDs | Models are useless until the bank has retained knowledge; refresh is the real product |
| Version-controlled declarations | Extend `.orto/hindsight/bank-template.json` (or a sibling mental-models section) for project-specific queries, tags, and triggers | Durable, shareable, reviewable: same as mission/directives |
| Best-practice guidance | When to use auto-refresh vs manual; tag/`tags_match` pitfalls; agent “prefer reflect for playbook questions” | Prevent empty refreshes and over-eager regeneration of curated policy docs |

Do **not** fold mental-model curation into `init` prompts. Keep generation in `configure` / template; keep apply separate; add refresh after `seed`. Multi-provider: treat mental models as a **Hindsight adapter** capability; Mem0 path later can expose extraction instructions + category/metadata guidance without inventing a fake mental-model API.

- [x] Document mental-model role, tagging, configure wizard, and post-seed CLI: see [docs/mental-models.md](./docs/mental-models.md) (user guide) and [docs/hindsight-mental-models.md](./docs/hindsight-mental-models.md) (design)
- [x] Fix default template refresh safety: tagged models default to `all_strict` source matching; align seed tags **or** set `trigger.tags_match` (e.g. `any`) so first refresh is not empty
- [x] Interactive `configure` wizard (TTY) for starter models, tagging mode, and refresh policy; `--yes` / flags for non-interactive
- [x] `orto mental-model`: list / get / create / update / refresh / clear / tags against the configured bank (`--dry-run`; refresh dry-run uses upstream dry-run-refresh; poll async operations like seed; `--save-template` opt-in write-back)
- [x] Idempotent apply of declared models from the bank template (stable `id`s; create-or-update; tags / `tags_match` / triggers preserved)
- [x] Optional post-seed hook: `seed --refresh-mental-models` (opt-in; documents overlap with `refresh_after_consolidation`)
- [x] Refresh policy presets: differentiated defaults (auto for evolving starters; manual for `coding-standards`); trigger typing includes `mode` / full `tags_match` / optional `min_refresh_interval_seconds` (`delta` still optional later; Jev: [JEV-16](https://github.com/zanuka/orto/issues/51), [JEV-20](https://github.com/zanuka/orto/issues/53))
- [x] Agent integration hint: AGENTS / Cursor snippets prefer `reflect` / mental models for playbook questions; `recall` for narrow facts. Optional routing judge: `judgeLookupRoute` ([JEV-25](https://github.com/zanuka/orto/issues/26))
- [x] Provider boundary: Hindsight mental-model helpers stay in `src/providers/hindsight/`; no fake Mem0 mental-model surface

**Goal:** After seed, agents get consistent, high-priority answers to the project’s recurring questions: not just a bag of retained facts.

## Phase 7: Optional Jev judgment layer + Reliability

### Optional Jev judgment layer

[Jev](https://docs.typesafe.ai/introduction) (TypeSafe System One) is an opt-in judge for bounded decisions: what to retain, what is stale, what to seed first, and when a human should confirm.
Hindsight stays the memory backend and the CLI provider.
With no `ORTO_TYPESAFE_API_KEY` and no `--judge jev`, the CLI keeps today's offline heuristics.
Orto owns scanning, side effects, and apply.
Jev returns typed choices and scores.
Low confidence queues a dry-run or a confirmation.
Secrets and denylisted paths stay on the machine.

Product rule: [docs/jev.md](./docs/jev.md).
Where it sits: [docs/jev-integration.md](./docs/jev-integration.md).
Tracked in [JEV-0](https://github.com/zanuka/orto/issues/58) and the [open `jev` issues](https://github.com/zanuka/orto/issues?q=is%3Aissue+is%3Aopen+label%3Ajev).
The checklist groups those tickets.
The [issue index](#jev-issue-index) lists the epic.
JEV-1 through JEV-35 are done in the checklist (JEV-12, JEV-13, and JEV-22 through JEV-35 helpers included; JEV-27 closed as registry path resolve).
JEV-1 through JEV-10 and JEV-27 are closed on GitHub.
Phase 7 follow-up [#104](https://github.com/zanuka/orto/issues/104) closed (keep-and-connect control plane). [#103](https://github.com/zanuka/orto/issues/103) closed with retain-assist no / propose opt-in (see [docs/benchmarks/jev-effectiveness.md](./docs/benchmarks/jev-effectiveness.md)).

- [x] Product rule: `docs/jev.md` states Jev is a judge, not a backend (opt-in, offline fallback, do-not-build, confidence gate, state budget). ([JEV-1](https://github.com/zanuka/orto/issues/20))
- [x] Judge port: `Judge` interface (`off` / `heuristic` / `jev`), `--judge` / `--confidence` / `--strict` on seed/store/prune, TypeSafe HTTP client with offline fallback. Missing key with `--judge jev` is a hard error; network/429/5xx fall back to heuristics unless `--strict`. Default path makes no TypeSafe calls. ([JEV-2](https://github.com/zanuka/orto/issues/21))
- [x] State sanitization before TypeSafe calls (secrets, denylist, size). `buildJevState` skips denylisted paths and inline secrets, caps the excerpt, and `JevJudge` refuses to POST a payload that fails those checks. ([JEV-3](https://github.com/zanuka/orto/issues/22))
- [x] Relevance gate before retain: after the heuristic filter, `seed --judge jev` asks `is_durable`, `is_ephemeral`, `in_scope`, and a durability score in one call. High-confidence rejects are skipped. Scores below `--confidence` stay in the dry-run review queue and are not retained. Without `--judge jev`, seed is unchanged. ([JEV-4](https://github.com/zanuka/orto/issues/30))
- [x] Section-level keep/skip: the same questions run once per `orto:<path>#<section>`. Dry-run prints one row per document id, so one README can retain an architecture section and skip a changelog section. Headings the heuristic would drop are judged only when `--judge jev` is on. ([JEV-5](https://github.com/zanuka/orto/issues/36))
- [x] Knowledge-kind taxonomy: the same `seed --judge jev` call asks a `kind` choice. Criteria (`what`, `not_for`, `examples`) live in `src/judge/knowledge-kinds.json`. Dry-run prints the kind and probabilities. Confident `noise` and `style_pref` are not retained. Other confident kinds stamp `knowledge:<kind>`. `document_id` stays `orto:<path>#<section>`. ([JEV-6](https://github.com/zanuka/orto/issues/37))
- [x] Contradiction check before retain: `seed --judge jev` recalls up to 5 observation summaries and asks one `relation` choice (`supports`, `extends`, `supersedes`, `contradicts`, `unrelated`) when that list has at most 3 ids. Four or five overlaps use a `conflicts_with_<n>` noul each. Confident `supersedes` or `contradicts` retains the section once with metadata pointing at the old observation id. `supports`, `extends`, and `unrelated` retain normally, with no extra item. Dry-run prints the relation and does not retain or delete. ([JEV-7](https://github.com/zanuka/orto/issues/38))
- [x] PII / secret second pass: the same `seed --judge jev` call asks `contains_secret` and `contains_pii`, where a high score means unsafe. A confident secret is a hard skip, with a stderr warning that names the path and does not print the secret. A confident personal-data answer is skipped. A mid-range score stays in review and is not retained. A local `sk-` token or PEM block skips before the TypeSafe call. A clean ADR is not flagged. ([JEV-8](https://github.com/zanuka/orto/issues/39))
- [x] Citation support after extract: when `seed --judge jev` keeps a section, Hindsight previews the facts it would extract (read-only, no persistence). One Jev call per section asks `supported_by_source_<n>` and a `support_<n>` choice (`quoted`, `implied`, `unsupported`) for those facts together. A high-confidence `unsupported` answer is not retained. A quote of the section is kept. Retain sends the kept fact text, so this filters the Hindsight extractor and does not run a second one. At most 12 facts are judged in that call. Dry-run does not retain or write the manifest. If the preview returns no facts, or the preview fails, the section is retained as written. ([JEV-9](https://github.com/zanuka/orto/issues/40))
- [x] Propose allowlist adoption: `store --propose-adopt --judge jev` asks `should_adopt` and the knowledge `kind` once per new durable file. A confident durable kind is printed as a proposal. A dependency readme or other non-durable markdown is not proposed. The allowlist changes only with `--apply`, and nothing is retained. Default `store` does not adopt new files. ([JEV-10](https://github.com/zanuka/orto/issues/41))
- [x] Composite seed priority and retain budget: `seed --budget N --judge jev` ranks changed sections from durability, centrality, supersession, fanout, and secret risk. Weights live in `judge.priorityWeights`. Dry-run prints the ordered queue and a cutoff. Only the top N are retained. The rest stay pending in the seed manifest. ([JEV-11](https://github.com/zanuka/orto/issues/50))
- [x] `store` edit durability gate: `store --judge jev` asks `claim_changed`, `looks_like_workaround`, and `action`. Wording-only skips retain and still updates the content hash. A temporary workaround stays in review. A real claim change re-retains. Without `--judge jev`, store is unchanged. ([JEV-12](https://github.com/zanuka/orto/issues/31))
- [x] Watcher high-signal gate helper: `judgeWatcherGate` asks `durable_claim_changed` and `behavior_delta`. Formatting-only changes skip. High `behavior_delta` enqueues a seed path. No `watch` CLI command ships with this helper. ([JEV-13](https://github.com/zanuka/orto/issues/42))
- [x] Audit plan: `orto audit --judge jev` judges bank documents one at a time (`still_supported_by_repo`, `superseded`, `action`) and writes `.orto/local/audit-plan.json` plus a stdout table. The bank is never mutated. `--dry-run` prints the table without writing the plan. Missing `ORTO_TYPESAFE_API_KEY` is a hard error. ([JEV-14](https://github.com/zanuka/orto/issues/32))
- [x] Layer-specific aging: the audit planner biases Jev answers per Hindsight layer (world/experience archive on source-gone or unsupported hash mismatch; observations supersede on low proof + contradiction; mental models prefer refresh over delete; documents re-retain when rewritten and archive when the source is gone). ([JEV-15](https://github.com/zanuka/orto/issues/43))
- [x] Mental-model freshness: `orto audit --judge jev` judges pinned models with `model_still_answers_source_query`, `new_evidence_since_refresh`, and `leave|refresh|retarget_query|archive`. Refresh marks the plan without delete; `retarget_query` is review-only and does not rewrite the source query. ([JEV-16](https://github.com/zanuka/orto/issues/51))
- [x] Apply audit plan: `orto prune --apply --plan .orto/local/audit-plan.json` runs high-confidence allowed actions. Without `--apply` nothing mutates; without `--allow-delete` no deletes; refresh uses the Hindsight refresh path; supersede records provenance; stale plans refuse; re-apply is idempotent. ([JEV-17](https://github.com/zanuka/orto/issues/52))
- [x] Score generated bank mission / directives: `configure --judge jev` asks `mission_fit` and `directives_conflict_with_docs`. Low mission_fit with high confidence prints review guidance and skips the template write unless `--yes`. Default configure is unchanged. Jev does not author the prose. ([JEV-18](https://github.com/zanuka/orto/issues/23))
- [x] Choose extraction aggressiveness from repo shape: `configure --judge jev` asks choice `extraction` (`conservative` | `standard` | `greedy`) from a compact durable-source snapshot (counts by kind, ADR presence, docs bytes). Maps to Hindsight `retain_extraction_mode` and writes `bankTemplate.extraction` in config for operator override (`--extraction` or edit config). Tiny one-README → conservative; docs/adr can select standard/greedy. ([JEV-19](https://github.com/zanuka/orto/issues/24))
- [x] Propose mental-model catalog questions: `orto mental-model propose --judge jev` scores a curated standing-question catalog (`should_propose`) against a compact repo snapshot, skips ids already in the bank template, and prints `{ title, source_query, kind, confidence }` proposals. `--apply` interactively selects (or `--yes` / `--ids`) and creates models with catalog tags + template write; default propose still creates nothing. Jev does not author the prose. ([JEV-20](https://github.com/zanuka/orto/issues/53))
- [x] Consistent retain tags: `seed --judge jev` asks Choice `layer`, `domain`, and `stability` on the relevance call and composes confident tags (`layer:*`, `domain:*`, `stability:frozen|evolving`) onto retained candidates with knowledge-kind tags. Vocabulary is versioned in `src/judge/retain-tags.json` and documented in `docs/retain-tags.md`. ([JEV-21](https://github.com/zanuka/orto/issues/54))
- [x] MCP `retain` guardrail: `judgeMcpRetain` asks `is_durable_project_knowledge`, `is_session_fluff`, and `action` (`allow` | `deny` | `suggest_seed_instead`). Default deny on fluff / low confidence; judge-off heuristic still denies chat-shaped payloads and allows ADR-shaped ones. `orto mcp` agent/Cursor rules tell agents to use `orto seed` / `store` instead of mid-session retain. ([JEV-22](https://github.com/zanuka/orto/issues/44))
- [x] Recall rerank before context stuffing: `judgeRecallRanked` / `packRecallContext` score recalled passages for task relevance (batched Score questions). Default path is pass-through (raw MCP `recall` unchanged). Opt in with `rank: true`; confident low scores are omitted from the packed string; judge-off uses token-overlap heuristics. Latency note vs unranked recall is documented. ([JEV-23](https://github.com/zanuka/orto/issues/25))
- [x] Recall still-true check: `judgeRecallVerified` asks Noul `still_true_given_current_excerpt` per recalled passage when opted in (`verify: true` or `ORTO_JEV_RECALL_VERIFY=1`). Default off / pass-through. Confident contradictions are marked `stale` in the harness result; missing source files mark stale / skip verify without crashing recall. ([JEV-24](https://github.com/zanuka/orto/issues/45))
- [x] Lookup routing: `judgeLookupRoute` asks Choice `lookup` (`mental_model` | `reflect` | `recall`) from the agent question + known model titles. Default off / pass-through (`route: true` or `ORTO_JEV_LOOKUP_ROUTE=1`). Standing title matches prefer mental_model; one-off facts prefer recall; why/how synthesis prefers reflect. Harness calls the matching Hindsight API; Jev does not synthesize the answer. ([JEV-25](https://github.com/zanuka/orto/issues/26))
- [x] Needs-bank gate: `judgeNeedsBank` asks Noul `needs_project_bank` on an agent task request. Harness-agnostic for Claude Code, Codex, Cursor, Pi, and other popular agentic workflows (Firstmate optional). Default off (`needsBank: true` or `ORTO_JEV_NEEDS_BANK=1`). Confident no → `skip_bank` (pure code, no recall/reflect). Confident yes → `use_bank`. Uncertain → escalate to the operator. `orto mcp` prints the policy notes on those harness snippets and still works with the judge off. ([JEV-26](https://github.com/zanuka/orto/issues/27))
- [x] Task follow-up gate: `judgeTaskFollowup` asks Choice `followup` (`retain_to_bank` | `pr_only` | `both`) after a PR/merge/task summary. Harness-agnostic for Claude Code, Codex, Cursor, Pi, and other popular agentic workflows (Firstmate optional). Default off (`followup: true` or `ORTO_JEV_TASK_FOLLOWUP=1`). ADR/standards merges → `retain_to_bank` or `both` (queue `orto store`/`seed`; never MCP-retain). Pure bugfix PRs → `pr_only`. Uncertain → escalate. `orto mcp` prints the policy notes and still works with the judge off. ([JEV-28](https://github.com/zanuka/orto/issues/34))
- [x] Escalate vs dispatch gate: `judgeEscalateDispatch` asks Noul `needs_captain` + Choice `crewmate` (charter ids from the distro list + `ask_captain`) before spawning a worker. Harness-agnostic for multi-agent workflows (Firstmate primary; Claude Code / Codex / Cursor / Pi wrappers welcome). Default off (`dispatch: true` or `ORTO_JEV_ESCALATE_DISPATCH=1`). Never invent crewmates; empty list → `ask_captain` only. Architecture-invariant work → escalate. Typo/test-fix with a listed implementer → dispatch. `orto mcp` prints the policy notes and still works with the judge off. ([JEV-29](https://github.com/zanuka/orto/issues/35))
- [x] Scout-report seedability: `judgeScoutSeedability` asks Noul `is_durable_scout_report` / `is_scratch_pad` + Choice `seed`|`skip`|`review` for investigation reports (typically `data/<id>/report.md`). Default off (`scoutSeed: true` or `ORTO_JEV_SCOUT_SEEDABILITY=1`). Durable findings queue `orto store`/`seed` (never MCP-retain); scratch pads skip; uncertain → review. Docs point captains at TypeSafe's official agent skill (`https://docs.typesafe.ai/agent-skill.md`) without wrapping their installer. `orto mcp` prints the policy notes and still works with the judge off. ([JEV-30](https://github.com/zanuka/orto/issues/46))
- [x] Multi-bank fact routing: `judgeBankRoute` asks Choice `bank` from configured company-brain bank ids plus `current` and `ask`. Default off (`routeBanks: true` or `ORTO_JEV_BANK_ROUTE=1`). Fewer than two banks never prompts; seed keeps `in_scope`. With billing and design-system banks, a design-token section does not seed the billing bank (`seedCurrent: false`). The helper does not open a second retain client. ([JEV-32](https://github.com/zanuka/orto/issues/47))
- [x] Destination-kind router: `judgeDestinationKind` asks Choice `destination_kind` (`institutional` | `personal_preference` | `temporal_episode`). Default off (`destinationKind: true` or `ORTO_JEV_DESTINATION_KIND=1`). Institutional stays on Hindsight. A style preference selects Mem0 only when that provider is configured. A temporal episode selects Graphiti only when that provider is configured. An unconfigured destination defaults to Hindsight and warns. No crash. This shipped after JEV-32: bank routing runs only when the resolved provider is still Hindsight. Mem0 and Graphiti adapters are not wired into seed yet. ([JEV-31](https://github.com/zanuka/orto/issues/55))
- [x] Firstmate project bank resolve: captain-home registry (`$FM_HOME/.orto/projects.json`) maps a durable clone to its bank; the `project-bank` skill attaches that bank card by path. The proposed Choice `project` gate did not ship. ([JEV-27](https://github.com/zanuka/orto/issues/33), closed)
- [x] Share safety: `orto share --profile public` or `hindsight-cloud` with `--judge jev` asks `safe_outside_trusted_network`, `leaks_internal_urls_or_customers`, `sensitivity` (0-3), and Choice `profile_ok` (`local_only` | `vpn` | `public_ok`). An internal runbook with private hostnames cannot pass `public_ok`. A public-by-design standards doc can. Orto applies or refuses the profile. Jev does not publish. Share without `--judge` keeps the Phase 4 profile checks only. ([JEV-33](https://github.com/zanuka/orto/issues/56))
- [x] Heuristic eval: `pnpm test` and `pnpm eval:judge` score a human-labeled keep/skip/kind fixture with recorded Jev answers and no API key. `ORTO_EVAL_JUDGE_LIVE=1 pnpm eval:judge` is the optional live job. Disagreements are heuristic tweaks. Jev is the yardstick, not a runtime requirement. A security heading with a real standard is kept. Changelog, install, and quick-start headings stay skipped. ([JEV-34](https://github.com/zanuka/orto/issues/48))
- [x] Bank drift: `orto status` samples at most 50 memories (default 20, one document list page) and prints `supported / sampled` plus a date. With the judge off, support means the source file is still present. With `--judge jev`, support means a confident `still_supported_by_repo`. `orto audit` prints the same summary for its document sample and stores it on the plan. ([JEV-35](https://github.com/zanuka/orto/issues/49))
- [x] Jev seed scorecards across doc, ADR, and API-contract repos: five dry-run scenarios recorded in [docs/jev-seed-scorecards.md](./docs/jev-seed-scorecards.md). Jev-alone at default confidence 0.80 fails every scenario on durable recall (precision held; misses are low-confidence `review` / skip). Follow-ups are confidence / needed-set proof ([#103](https://github.com/zanuka/orto/issues/103)) and a cheaper keep-and-connect control plane ([#104](https://github.com/zanuka/orto/issues/104)). ([#102](https://github.com/zanuka/orto/issues/102))
- [x] Prove whether Jev picks facts that improve MCP answers: needed-set approved; Phase 1 offline variants posted; no retain variant cleared the >=20% noise bar so Phase 2 live MCP A/B was not run; closing note is retain assist **no**, mental-model propose **opt-in yes**; public summary in [docs/benchmarks/jev-effectiveness.md](./docs/benchmarks/jev-effectiveness.md) (operator log [docs/jev-103-phase0-findings.md](./docs/jev-103-phase0-findings.md)). ([#103](https://github.com/zanuka/orto/issues/103))
- [x] Make keep-and-connect seed decisions cheaper, explicit, and measurable (borderline / `code-keep` / `code-skip` control plane, overlapping scores, bounded links, `judge.decisions` config, decision traces, `--no-judge-type` / `--no-judge-link`). ([#104](https://github.com/zanuka/orto/issues/104))

Deferred (still tracked under the Jev epic; land with later phases):

- Multi-bank retain CLI (routing decision shipped as [JEV-32](https://github.com/zanuka/orto/issues/47); writing into the other bank is still Phase 8)
- Maglio work-order invariant check: [maglio#1](https://github.com/zanuka/maglio/issues/1) (JEV-36, moved out of this repo)
- Strumentario instrument-output check: [strumentario#41](https://github.com/zanuka/strumentario/issues/41) (JEV-37, moved out of this repo)

### Jev issue index

Issue index as of 5 December 2026.
JEV-1 through JEV-35 are done in the checklist (JEV-12, JEV-13, and JEV-22 through JEV-35 helpers included; JEV-27 closed as registry path resolve, Choice `project` not shipped). JEV-32 (bank route) landed before JEV-31 (destination kind).
JEV-1 through JEV-10 and JEV-27 are closed on GitHub.
Open [`jev`-labeled issues](https://github.com/zanuka/orto/issues?q=is%3Aissue+is%3Aopen+label%3Ajev) remain for reliability and DX follow-ups.
Closed duplicate epic [#19](https://github.com/zanuka/orto/issues/19) is superseded by [#58](https://github.com/zanuka/orto/issues/58).
Scorecard evidence for [#102](https://github.com/zanuka/orto/issues/102) is closed.
MCP usefulness for [#103](https://github.com/zanuka/orto/issues/103) is closed (retain assist no; propose opt-in; see [docs/benchmarks/jev-effectiveness.md](./docs/benchmarks/jev-effectiveness.md)).
Keep-and-connect control plane for [#104](https://github.com/zanuka/orto/issues/104) is closed.

| ID | Issue | Title |
|----|-------|-------|
| JEV-0 | [#58](https://github.com/zanuka/orto/issues/58) | Optional Jev judgment layer for Orto (epic) |
| JEV-1 | [#20](https://github.com/zanuka/orto/issues/20) | Product rule: Jev is a judge, not a backend (closed) |
| JEV-2 | [#21](https://github.com/zanuka/orto/issues/21) | Judge interface, CLI flags, and offline fallback (closed) |
| JEV-3 | [#22](https://github.com/zanuka/orto/issues/22) | Sanitize Jev state (secrets, denylist, size) (closed) |
| JEV-4 | [#30](https://github.com/zanuka/orto/issues/30) | Relevance gate before retain (closed) |
| JEV-5 | [#36](https://github.com/zanuka/orto/issues/36) | Section-level keep/skip (not file-level) (closed) |
| JEV-6 | [#37](https://github.com/zanuka/orto/issues/37) | Knowledge-kind taxonomy (closed) |
| JEV-7 | [#38](https://github.com/zanuka/orto/issues/38) | Contradiction check against existing observations (closed) |
| JEV-8 | [#39](https://github.com/zanuka/orto/issues/39) | PII / secret second pass (closed) |
| JEV-9 | [#40](https://github.com/zanuka/orto/issues/40) | Citation support check after retain / extract (closed) |
| JEV-10 | [#41](https://github.com/zanuka/orto/issues/41) | Propose `store` allowlist adoption for new durable files (closed) |
| JEV-11 | [#50](https://github.com/zanuka/orto/issues/50) | Composite seed priority + retain budget |
| JEV-12 | [#31](https://github.com/zanuka/orto/issues/31) | `store` edit durability gate |
| JEV-13 | [#42](https://github.com/zanuka/orto/issues/42) | Watcher / event-driven re-seed: high-signal gate (Phase 8) |
| JEV-14 | [#32](https://github.com/zanuka/orto/issues/32) | `orto audit --judge jev` writes a prune/refresh plan (done in checklist) |
| JEV-15 | [#43](https://github.com/zanuka/orto/issues/43) | Layer-specific aging policy (done in checklist) |
| JEV-16 | [#51](https://github.com/zanuka/orto/issues/51) | Mental-model freshness: refresh vs leave (done in checklist) |
| JEV-17 | [#52](https://github.com/zanuka/orto/issues/52) | Apply audit plan with explicit confirmation (done in checklist) |
| JEV-18 | [#23](https://github.com/zanuka/orto/issues/23) | Score generated bank mission / directives (done in checklist) |
| JEV-19 | [#24](https://github.com/zanuka/orto/issues/24) | Choose extraction aggressiveness from repo shape |
| JEV-20 | [#53](https://github.com/zanuka/orto/issues/53) | Propose mental-model catalog questions |
| JEV-21 | [#54](https://github.com/zanuka/orto/issues/54) | Consistent tag assignment |
| JEV-22 | [#44](https://github.com/zanuka/orto/issues/44) | MCP `retain` guardrail (highest-priority runtime use) |
| JEV-23 | [#25](https://github.com/zanuka/orto/issues/25) | Rerank recalled passages before context stuffing |
| JEV-24 | [#45](https://github.com/zanuka/orto/issues/45) | Still-true check at recall time |
| JEV-25 | [#26](https://github.com/zanuka/orto/issues/26) | Route `reflect` vs `recall` vs mental-model lookup |
| JEV-26 | [#27](https://github.com/zanuka/orto/issues/27) | Needs-bank gate: does this task need the project bank? |
| JEV-27 | [#33](https://github.com/zanuka/orto/issues/33) | Firstmate: which Orto project bank? (closed: registry path resolve; Choice `project` not shipped) |
| JEV-28 | [#34](https://github.com/zanuka/orto/issues/34) | Task follow-up: knowledge update vs PR-only vs both |
| JEV-29 | [#35](https://github.com/zanuka/orto/issues/35) | Escalate vs dispatch: needs_captain + which crewmate |
| JEV-30 | [#46](https://github.com/zanuka/orto/issues/46) | Scout report seedability + official TypeSafe skill pointer |
| JEV-31 | [#55](https://github.com/zanuka/orto/issues/55) | Destination-kind router (not vendor lock-in) |
| JEV-32 | [#47](https://github.com/zanuka/orto/issues/47) | Multi-bank fact routing |
| JEV-33 | [#56](https://github.com/zanuka/orto/issues/56) | Deployment-profile safety gate before public share |
| JEV-34 | [#48](https://github.com/zanuka/orto/issues/48) | Golden-set judge to tune heuristics |
| JEV-35 | [#49](https://github.com/zanuka/orto/issues/49) | Bank drift metric (`orto status` / audit summary) |
| JEV-36 | [maglio#1](https://github.com/zanuka/maglio/issues/1) | Maglio: work order vs bank invariant (moved to Maglio) |
| JEV-37 | [strumentario#41](https://github.com/zanuka/strumentario/issues/41) | Strumentario: instrument output vs bank standard (moved to Strumentario) |

### Reliability & Developer Experience

- [x] Status / health commands (bank drift summary: [JEV-35](https://github.com/zanuka/orto/issues/49); store queue summary when jobs are pending)
- [x] Retain plan / progress / summary / honest exit for `seed` and `store` ([#140](https://github.com/zanuka/orto/issues/140))
- [ ] Better error messages and recovery paths
- [ ] Bank rename / re-id: when the repo (or desired bank id) changes, keep the same retained knowledge under the new name; update `.orto/` config, bank template, seed manifest, and MCP/agent wiring (`--dry-run`). Do not require a full re-seed into an empty bank
- [ ] Config schema + validation
- [ ] Test coverage for core extraction and template logic
- [ ] Documentation site or expanded examples

**Goal:** Operators can preview keep/skip scores with `seed --dry-run --judge jev` when opted in, and every retain, prune, and share still happens only in Orto behind a confidence gate. The default path (no TypeSafe) feels solid enough for daily use on real projects.

## Phase 8: Advanced & Extensibility

- [ ] File watcher / event-driven re-seeding (wire `judgeWatcherGate` / `collectSeedEnqueue` into an opt-in watch loop; enqueue already converges on `.orto/local/store-queue.json` from [#105](https://github.com/zanuka/orto/issues/105); gate helper: [JEV-13](https://github.com/zanuka/orto/issues/42))
- [ ] Optional source-layer search companion (qmd, opt-in, operator-installed; never a memory provider or default lookup path)
  - [ ] [#178](https://github.com/zanuka/orto/issues/178): optional qmd MCP wiring and agent guidance for source-layer search (opt-in, not vendored)
  - [ ] [#179](https://github.com/zanuka/orto/issues/179): optional qmd-assisted `store --propose-adopt` triage for large doc trees
- [ ] Multi-provider support: Hindsight remains first-class and the default; other backends are opt-in CLI options
  - [ ] Multi-provider foundation (extract `HindsightProvider`, `--provider` dispatch; destination-kind decision shipped: [JEV-31](https://github.com/zanuka/orto/issues/55), follow-up: [#117](https://github.com/zanuka/orto/issues/117))
  - [ ] Mem0 adapter
  - [ ] Graphiti / Zep adapter: **seed destination only** (see [docs/graphiti-integration.md](./docs/graphiti-integration.md))
    - [ ] OSS HTTP transport spike (`add_episode` + `group_id`)
    - [ ] `init` / `configure` / `seed --dry-run` / incremental `seed`
    - [ ] Software ontology (`software-v1`) + extraction instructions
    - [ ] Optional Zep Cloud runtime (`--provider zep`)
    - [ ] `mcp` / `docker print` point at official Graphiti docs (do not vendor compose)
  - [ ] Cognee adapter (later)
- [ ] Multi-bank and multi-repo company brains (routing decision shipped: [JEV-32](https://github.com/zanuka/orto/issues/47); retain into the other bank is still this phase)
  - [x] Deterministic bank routing in config (free path for [JEV-32](https://github.com/zanuka/orto/issues/47)) ([#113](https://github.com/zanuka/orto/issues/113))
  - [x] Repo-qualified document ids for banks written by more than one repo ([#111](https://github.com/zanuka/orto/issues/111))
  - [x] `orto mcp`: wire shared banks a project reads beside its own bank ([#112](https://github.com/zanuka/orto/issues/112))
  - [x] Audience guard: refuse knowledge whose readers are narrower than the bank's readers ([#110](https://github.com/zanuka/orto/issues/110))
- [ ] External durable sources (beyond git repos)
  - [x] `orto import`: Markdown snapshots of external pages with source frontmatter ([#107](https://github.com/zanuka/orto/issues/107))
  - [x] Prune external sources when a page is gone, archived, or moved ([#108](https://github.com/zanuka/orto/issues/108))
  - [x] Content secret scan on the free path for sources without a file path ([#109](https://github.com/zanuka/orto/issues/109))
  - [x] Explore MCP-backed external sources (Notion, Confluence, Google Docs) ([#106](https://github.com/zanuka/orto/issues/106); recommendation: [docs/external-sources.md](./docs/external-sources.md))
- [ ] Lightweight inspection UI (optional, later)
- [ ] Deeper ADR and decision-record parsers

**Goal:** Orto becomes the durable knowledge layer that agentic workflows can reliably build on.

---

### Guiding Constraints

- Prefer local control and self-hosting as the default; [Hindsight Cloud](https://docs.hindsight.vectorize.io/) is an explicit opt-in profile
- Hindsight-native first; other memory providers only if demanded and without compromising the Hindsight experience
- Team sharing must remain opt-in and profile-driven (local/LAN, VPN, public self-host, or Hindsight Cloud): never a forced cloud default
- Amplify existing engineering practices (ADRs, standards, clear architecture) rather than replace them
- Keep the CLI fast and the happy path short
- Stay focused on knowledgebases and agent context before expanding into broader agent orchestration

Feedback and real-world usage will reshape this plan. Open issues or discussions are the best way to influence direction.
