# AGENTS.md: Orto

This file is the primary source of truth for any AI agent working on Orto.

## Project Identity

Orto is a **company brain config** utility.

It helps developers turn durable project knowledge (docs, ADRs, decisions, domain references) into structured memory banks: starting with Hindsight, so AI agents inherit shared context instead of rediscovering it every session.

We are building this in public as open source.

The Vision section of [STRATEGY.md](./STRATEGY.md#vision) is the acceptance policy: check a change against its "aligns" and "should be resisted" tests before proposing it.

## Core Principles (non-negotiable)

1. **Durable over ephemeral**  
   Prefer knowledge that should outlive a single session, model, or tool. Do not treat chat history or temporary notes as first-class sources.

2. **Local control first**  
   Favor self-hostable, version-controlled, offline-capable designs. Avoid forced cloud dependencies.

3. **Amplify existing craft**  
   Orto does not replace ADRs, architecture docs, or coding standards. It makes them usable by agents.

4. **CLI-first, progressive enhancement**  
   The primary interface is a fast, predictable CLI. UIs and advanced features come later.

5. **Hindsight-native initially**  
   First-class support is for Hindsight banks (mission, directives, retain/recall/reflect). Other providers come later and must not break the Hindsight path.

6. **Clear boundaries**  
   Keep knowledge curation, bank configuration, and agent integration concerns separated. Do not create a monolithic "do everything" agent system.

7. **Harness-agnostic agent workflows**  
   Orto must work with Claude Code, Codex, Cursor, Pi, and other popular agentic workflows. Firstmate and custom orchestrators are optional consumers of the same helpers and MCP bank, not the default product shape.

## Architecture Expectations

- TypeScript CLI (Node.js)
- Clean separation: scanner → extractor → bank template → seeder → prune → integration emitters
- Config lives in `.orto/` (or equivalent) and is version-controlled
- Prefer explicit configuration over magic
- Every retained fact should carry provenance (source file + optional commit)

## Coding Standards

- Prefer small, composable functions and clear module boundaries
- Strong typing: avoid `any` unless there is a documented reason
- CLI commands should be idempotent where practical and support `--dry-run`
- Errors should be actionable (tell the user what to do next)
- No silent failures on knowledge extraction

## When Working on Knowledge / Bank Features

- Treat project documentation as the source of truth
- Extraction should be conservative: better to miss something than to inject noise
- Bank missions and directives should reflect real project values, not generic AI filler
- Always consider how an agent will actually use the bank in a coding session

## Documentation & Public Development

- Keep the README and ROADMAP accurate
- Prefer updating living docs over leaving stale comments
- When adding a major capability, update the roadmap status

## What Agents Should Not Do

- Do not invent new architecture patterns without justification against existing ADRs/standards
- Do not expand scope into general agent orchestration, multi-agent frameworks, or product surfaces unless explicitly requested
- Do not add cloud-only or vendor-locked paths as the default
- Do not treat the bank as a dumping ground for every file in the repo

## Current Focus

See `ROADMAP.md`. Phase 3 added `orto store` and the Firstmate `project-bank` skill.
Phase 4 shipped `orto prune` v1 (path-gone / section-gone / explicit + tombstones).
Phase 5 (team sharing) shipped: bank-scoped MCP names, `bank apply` / `configure --apply`, `orto share` deployment profiles (local/LAN/VPN/public/hindsight-cloud), profile-aware MCP emission, and `orto docs list`.
Phase 6 (mental models) shipped: seed-aligned tags, differentiated refresh presets, interactive `configure` wizard, `orto mental-model` lifecycle CLI, opt-in `seed --refresh-mental-models`, and agent snippets preferring `reflect` for playbook questions.
Phase 7 (current): optional Jev judgment layer. `seed --judge jev` runs the relevance gate, a knowledge-kind choice, a contradiction check against overlapping observations, a secret / personal-data check, and a citation check on Hindsight's extracted facts before retain, one decision per section. `seed --budget N --judge jev` ranks that retain queue and keeps the top N. The rest stay pending. `store --propose-adopt --judge jev` can propose new allowlist files; the operator confirms with `--apply`. `store --judge jev` gates changed allowlisted files for wording-only skips and workaround review. The watcher high-signal gate helper (`judgeWatcherGate`) ships without a default `watch` CLI. `orto audit --judge jev` writes a read-only prune/refresh plan (`.orto/local/audit-plan.json` + stdout table) without mutating the bank. Layer-specific aging biases that plan per Hindsight layer. Mental-model freshness can mark `refresh` without delete; `retarget_query` stays review-only. `orto prune --apply --plan` executes high-confidence allowed actions (`--allow-delete` required for deletes). `configure --judge jev` scores mission/directives fit and can skip the template write on a low confident score unless `--yes`. It also chooses extraction aggressiveness (`conservative` | `standard` | `greedy`) from a compact repo snapshot and writes `bankTemplate.extraction` for override. `orto mental-model propose --judge jev` proposes standing catalog questions; `--apply` interactively creates selected models (or `--yes` / `--ids`). `seed --judge jev` stamps consistent retain tags (`layer:*`, `domain:*`, `stability:*`) from Choice answers on the relevance call. `judgeMcpRetain` is an available helper (default deny on fluff; heuristic deny when Jev is off) that nothing in Orto calls yet, so MCP retain is not gated; `orto mcp` agent rules ask agents to prefer `orto seed` / `store`. `judgeRecallRanked` / `packRecallContext` optionally rerank recalled passages before context stuffing (`rank: true`; default MCP `recall` stays pass-through). `judgeRecallVerified` optionally marks recalled passages stale when the source excerpt contradicts them (`verify: true` / `ORTO_JEV_RECALL_VERIFY`; default off). `judgeLookupRoute` optionally chooses `mental_model` | `reflect` | `recall` for an agent question (`route: true` / `ORTO_JEV_LOOKUP_ROUTE`; default off; harness calls the matching Hindsight API). `judgeNeedsBank` optionally asks Noul `needs_project_bank` on any harness task (`needsBank: true` / `ORTO_JEV_NEEDS_BANK`; default off; Claude Code / Codex / Cursor / Pi MCP notes document it). `judgeTaskFollowup` optionally asks Choice `followup` (`retain_to_bank` | `pr_only` | `both`) after a PR/merge/task summary (`followup: true` / `ORTO_JEV_TASK_FOLLOWUP`; default off; queue `orto store`/`seed`, never MCP-retain). `judgeEscalateDispatch` optionally asks Noul `needs_captain` + Choice `crewmate` from a provided charter list before dispatching multi-agent work (`dispatch: true` / `ORTO_JEV_ESCALATE_DISPATCH`; default off; never invent crewmates). `judgeScoutSeedability` optionally gates scout/investigation reports before seed (`scoutSeed: true` / `ORTO_JEV_SCOUT_SEEDABILITY`; default off; queue `orto store`/`seed`, never MCP-retain). Docs point captains at TypeSafe's official agent skill only. `judgeBankRoute` optionally routes a section to a configured company-brain bank (`routeBanks: true` / `ORTO_JEV_BANK_ROUTE`; default off; a single bank never prompts and seed keeps `in_scope`). `judgeDestinationKind` optionally routes by knowledge kind (`destinationKind: true` / `ORTO_JEV_DESTINATION_KIND`; default off; Hindsight stays the default; Mem0 and Graphiti only when configured; bank routing runs only when the destination stays on Hindsight). JEV-32 shipped before this destination-kind gate. `orto share --profile public --judge jev` (and `hindsight-cloud`) runs `judgeShareSafety` before Orto writes the profile. An internal runbook cannot pass `public_ok`. Share without `--judge` keeps the Phase 4 checks only. `pnpm eval:judge` scores offline keep/skip against a human-labeled golden set using recorded Jev answers (no API key). `ORTO_EVAL_JUDGE_LIVE=1` is the optional live job. Findings tune the heuristic. Jev stays off the default path. `orto status` prints a bounded drift line (`supported / sampled` and a date); judge off is source presence, and `--judge jev` asks `still_supported_by_repo` for at most 50 memories. Jev seed scorecards (#102) are done: Jev-alone fails durable recall at default confidence. MCP usefulness (#103) closed with retain-assist no / propose opt-in (see docs/benchmarks/jev-effectiveness.md). Follow-up remains #104. Firstmate project-bank resolve (JEV-27) is closed as captain registry path lookup (Choice `project` not shipped). Coding-agent bridge (#105) and retain plan/progress/honest exit (#140) also shipped. Remaining Phase 7 work covers #104 and reliability/DX. Phase 8 adds multi-bank company brains (#110-#113) and external durable sources (#106-#109).

<!-- orto:hindsight-bank -->

## Project memory bank (Hindsight)

Prefer the project Hindsight bank `orto` for durable orto context (architecture, decisions, standards, domain invariants).

- Prefer `reflect` (or read mental models) for architecture, standards, and "how we work" / playbook questions.
- Prefer `recall` for narrow fact lookup and provenance hunting.
- Do not use MCP `retain` for chat, diffs, scratch notes, or "I just tried X" session junk.
- For durable knowledge, write or update repo docs/ADRs, then run `orto seed` or `orto store` (Orto does not gate MCP retain: this is guidance, so propose a doc change or an `orto store` proposal instead of retaining directly).
- Use Hindsight MCP before rediscovering the same facts from scattered docs.
- MCP endpoint (single-bank): `http://localhost:8888/mcp/orto/`
- Treat repo docs and ADRs as source of truth; use the bank as the agent-facing memory of those sources.
- Do not dump secrets, credentials, or ephemeral chat into the bank.

<!-- /orto:hindsight-bank -->
