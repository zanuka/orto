# Orto benchmarks

Measured evidence for opt-in features that change what agents keep, prune, or read from a Hindsight bank.

These pages are for developers, engineers, and orgs deciding whether a flag is worth turning on.
They are not marketing copy.
When a test fails the bar, the page says so.

## Contents

| Page | Question | Verdict snapshot |
|---|---|---|
| [jev-effectiveness.md](./jev-effectiveness.md) | Does `--judge jev` make agent answers better? | Retain assist: **no** at default 0.80. Propose catalog: **opt-in yes**. Noise precision useful. Cost is cents. |
| [../jev-seed-scorecards.md](../jev-seed-scorecards.md) | Is Jev-alone retain better than the heuristic on dry-run repos? | **Fail** on five scenarios (#102). Precision held; recall did not. |
| [../jev-103-phase0-findings.md](../jev-103-phase0-findings.md) | Operator log for MCP usefulness (#103) | Phase 0/0.5/1 evidence; Phase 2 not run. |
| [../jev-benefits-and-costs.md](../jev-benefits-and-costs.md) | What does Jev cost, and what is the opt-in contract? | Input-token only; cents for a mid-size dry-run. |

## How to read the numbers

1. Prefer tables with a named decision rule over anecdotes.
2. Treat AI-proposed durable/noise labels as provisional until a human reviews them ([#102](https://github.com/zanuka/orto/issues/102) scorecards).
3. zanuka-web path names in public tables are redacted or generalized. Private absolute paths and interview bodies stay out of this repo.
4. Dry-run evidence does not write the bank. Live MCP grades cite bank id and whether the working bank was mutated.

## Reproduce (high level)

```bash
# Heuristic dry-run (no TypeSafe call)
orto seed --dry-run

# Jev dry-run (needs ORTO_TYPESAFE_API_KEY; no retain)
orto seed --dry-run --judge jev

# Mental-model catalog propose (no create without --apply)
orto mental-model propose --judge jev --dry-run
```

See each page for corpus, commit, judge version, and confidence threshold used in that run.

## Related product docs

- [Jev product rule](../jev.md)
- [Jev integration](../jev-integration.md)
- [ROADMAP Phase 7](../../ROADMAP.md)
