# Why Orto (and why the Jev layer)

Orto (Italian for kitchen garden / cultivated plot) is the cultivated knowledge plot that agents inherit.
This is a developer-facing explanation of what Orto adds over default Hindsight, and what the optional Jev integration specifically adds. Use it for README sections, talks, issue discussions, or onboarding notes.

---

## The short version

**Hindsight is the memory bank. Orto is the company-brain config that turns your repo’s durable docs into a bank agents can actually trust.**

Default Hindsight will retain whatever you hand it and extract facts from it. That works, but the quality of the bank is then “whatever landed in retain.” Orto sits in front of that: it scans the repo, prefers decisions / invariants / architecture over noise, tracks provenance, re-seeds only what changed, and (with `--judge jev`) asks a typed “is this worth retaining?” before spending a Hindsight retain.

---
 
## What Orto adds over default Hindsight (even with Jev off)

| Default Hindsight | Orto on top |
|---|---|
| You decide what to `retain` | The default scanner finds root README and vision files, docs, and ADRs. `AGENTS.md` guides agents; it is not a default seed source. |
| Facts are extracted from whatever you send | Heuristics already prefer decisions, invariants, architecture over changelogs, TOCs, badge walls |
| Full re-ingest if you want freshness | `seed` checks the file hash before sending section-level retain items. Editing one section can still resend others from the same file. |
| Provenance is whatever you attach | Source path + commit are first-class |
| MCP is yours to wire | `orto mcp` emits ready configs/rules for Claude Code, Codex, Cursor, Pi, and other popular harnesses (Grok Build native emission tracked in [#163](https://github.com/zanuka/orto/issues/163)) |
| Bank mission / directives are manual | `init` / `configure` generate a bank template from the repo shape |
| Stale items stay until you clean them | `prune` groups path-gone / section-gone and tombstones so the same text doesn’t come back |
| Local / Docker is a separate setup | `orto docker` + local-first defaults |

**One-liner for developers:**

> Hindsight remembers what you give it. Orto decides *what from this repo* is worth giving it, keeps the link back to the source, and makes the bank usable from coding agents without a forced cloud path.

---

## What the Jev integration specifically adds

Hindsight 0.10.1 already has an opt-in Jev *reranker* for recall (listwise Choice over candidates). That improves ordering of what is already in the bank. It does **not** decide what should enter the bank.

The heuristic is the default retain path.
In the [seed benchmarks](./benchmarks/jev-effectiveness.md), Jev alone at the default confidence threshold missed needed ADRs.
The optional judge can still help an operator compare candidates, rank a limited retain budget, or review a proposal.

| Problem with “just upload the docs” | What `--judge jev` does |
|---|---|
| Changelogs, TOCs, generated API dumps, meeting notes still get retained | Noul `is_durable` / `is_ephemeral` + Score `durability` on the **section**, not the whole file |
| A README is 20% architecture, 80% badges | Section-level keep/skip (`path#section`) so one file can produce mixed rows |
| Huge monorepo diff, only a few real decisions | Rank candidates against a retain budget; you confirm |
| Extracted facts that the source does not actually support | Citation check after the extract preview: a high-confidence unsupported fact is not retained |
| You don’t know if the filter is better than heuristics | Golden-set (JEV-34) so offline keep/skip can improve even if most users never enable Jev |

**Preview an optional judgment:**

```text
orto seed --dry-run --judge jev
→ table of path, heading, keep/skip, scores, confidence
→ high-confidence rejects skipped
→ low-confidence items stay in review
→ no retain or manifest write
```

Without `--judge jev`, the CLI makes no TypeSafe calls, even if a key is set.
Jev never writes the bank or the repo.

---

## Comparisons to existing systems

**Vs dumping the whole docs tree into Hindsight:**

> Every changelog line and TOC you retain becomes noise that every future `recall` and `reflect` has to dig through. Orto + Jev scores the section first so retain is spent on the ADR or the architecture decision, not the badge wall.

**Vs “we already have heuristics”:**

> Compare the optional second pass with the heuristic on sections your agents need.
> Fewer retained sections is not a win if the bank loses a decision the team relies on.

**Vs Hindsight’s own Jev reranker:**

> Hindsight's reranker orders retrieved memories.
> Orto selects reviewed sources before retain. It asks agents to propose doc changes instead of retaining chat; it does not intercept direct Hindsight MCP writes.

**On cost and opt-in:**

> The default path needs no TypeSafe account.
> If you opt in, the [measured seed scenarios](./benchmarks/jev-effectiveness.md) give a better basis for estimating costs than a per-repository flat rate.

**On control:**

> Low confidence never silently applies. You see the table, you confirm prune, you set the threshold. Jev returns Choice / Score / Noul; Orto policy decides keep, skip, or escalate.

---

## Sources

- [company-brain.md](./company-brain.md): positioning for SWE teams
- [jev-integration.md](./jev-integration.md): job split and flow
- [jev-benefits-and-costs.md](./jev-benefits-and-costs.md): cost model and opt-in contract
- [benchmarks/jev-effectiveness.md](./benchmarks/jev-effectiveness.md): measured when `--judge jev` helps (and when it does not)
- Hindsight 0.10.1 TypeSafe reranker docs (recall-only; complementary to Orto’s pre-retain gate)
