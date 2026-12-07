# Jev seed scorecards

Evidence for [issue #102](https://github.com/zanuka/orto/issues/102): is the `orto seed --judge jev` retain set better than the offline heuristic on real repositories?

Org-facing summary of what these tables mean for `--judge jev` (including #103 MCP usefulness): [benchmarks/jev-effectiveness.md](./benchmarks/jev-effectiveness.md). Benchmarks index: [benchmarks/README.md](./benchmarks/README.md).

> **Labels are proposed, not human labels.** An AI agent assigned every `durable`, `noise`, and `unsure` value below. The issue asks for human labels, so each pass or fail is provisional until a person reviews them.

## Summary

All five scenarios fail the dry-run pass bar. Rule 6 (live seed, then recall three facts) was not run for any of them and is left for a human.

| Scenario | Repo | Jev totals | Rule 1 durable kept | Rule 2 no noise | Rule 3 review not majority | Rule 4 kinds | Rule 5 no writes | Result |
|---|---|---|---|---|---|---|---|---|
| 1. Product markdown | `orto` (baseline) | retain 15, skip 8, review 141 | fail | not recorded | fail | not recorded | not recorded | **fail** |
| 2. Narrative markdown | `zanuka-web` (sample) | retain 1, skip 57, review 197 | fail (9 of 10 missed) | pass | fail (9 of 10) | pass | pass | **fail** |
| 3. Decision records | `firstmate` | retain 24, skip 0, review 22 | fail (10 of 29 missed) | pass | pass (10 of 29) | pass | pass | **fail** |
| 4. Schema and contracts | `strumentario` | retain 7, skip 1, review 25 | fail (12 of 19 missed) | pass | fail (12 of 19) | pass | pass | **fail** |
| 5. Thin repo | `maglio` | retain 4, skip 27, review 27 | fail (12 of 16 missed) | pass | fail (11 of 16) | pass | pass | **fail** |

The scenario 1 rule 1 and 3 results are read from the issue's description of the baseline (it records that run as failing, with core sections dropped to `review`). The issue does not record the other rules.

What the four new runs have in common:

- **Precision held.** No section proposed as noise was retained in any run. A few Jev retains in scenario 3 are `unsure`.
- **Recall did not.** Every rule 1 miss was a low-score abstention or skip (`confidence below 0.80`, `kind confidence below 0.80`, `out of scope`, or `knowledge kind noise`). None was a contradiction, missing citation, or secret suspicion.
- **ADR-shaped and runbook-shaped text did better** (scenario 3) than principles, vision, and strategy prose (scenario 5) and how-to or field-reference sections (scenario 4).
- **Citation filtering never ran**, so every Jev retain here is unfiltered.

Changing the confidence default or retain policy is out of scope for #102. These tables are the input for that follow-up.

## Method

- CLI: `@orto-ai/cli` 0.1.3 built from commit `2d27416`, run as `node bin/orto.js`.
- Commands per scenario, on one commit: `orto seed --dry-run`, then `orto seed --dry-run --judge jev`. No `--force`, no `--strict`, default confidence 0.80.
- Judge model: `jev-1.14.0`. No run fell back to the heuristic.
- Hindsight: local server at `http://localhost:8888`, API 0.10.3, shared with other work on the same machine (Ollama `qwen2.5:7b` loaded).
- Each repo ran from a throwaway local clone with a scratch bank id `orto-eval-<repo>`. Fresh clones have no seed manifest, so every in-scope source counts as changed. No source working copy was modified.
- No live retain, store, prune, share, or bank apply ran. No clone gained a `.orto/local/` directory, so no seed manifest was written.
- The overlap recall failed in all four runs (`overlapping observations were not loaded, so the contradiction check was skipped`). The cause was not determined.
- All four runs printed `citation check skipped because dry-run extract failed`. A direct `dry-run-extract` call on a two-sentence input against a scratch bank also timed out after 100 seconds, well past the CLI's 20 second limit.
- Section ids are `orto:<path>#<slug>`. Tables omit the `orto:` prefix.
- Retain list: `both` (heuristic and Jev), `heuristic-only`, `Jev-only`, or `neither`.
- Judge input is capped at 6,000 characters per section, so Jev saw only the start of longer sections.

### Time and cost

| Scenario | Judged sections | Jev run wall time | Estimated input tokens | Estimated cost |
|---|---|---|---|---|
| 2. `zanuka-web` | 255 | 38 s | 717k | $0.030 |
| 3. `firstmate` | 46 | 484 s | 141k | $0.006 |
| 4. `strumentario` | 33 | 144 s (retry 164 s) | 90k | $0.004 |
| 5. `maglio` | 58 | 84 s | 152k | $0.006 |

Cost is an estimate, not an invoice: serialized state plus question definitions at 4 characters per token, priced at the $0.042 per million input tokens listed in [jev-benefits-and-costs.md](./jev-benefits-and-costs.md). The CLI does not report usage.

Wall time here is mostly citation preview timeouts: about 20 seconds for each Jev retain, with judging itself adding only a few seconds (about 18 s for the 255 sections of scenario 2). This is inferred from the timings, not instrumented.

## Scenario 1: product markdown (`orto`, baseline)

Copied from issue #102. It was not re-run.

- Commit `f1866db5b96ac07ff43b2039b3936ea9d13566ea`, bank `orto`, Hindsight `http://localhost:8888`.
- `orto seed --dry-run`: would retain 81 sections from 8 sources. 19 sources unchanged.
- `orto seed --dry-run --judge jev`: `retain 15, skip 8, review 141` in 14m 6s. Would retain 15 from 6 sources. Citation preview failed, so those 15 were not citation-filtered.
- Overlap: 6 sections in both retain lists. Jev added 9 the heuristic skipped (resolution order, local Docker helper, `orto share`, a few `public_api` and `runbook` notes). Jev dropped 75 heuristic keeps, almost all to `review`.
- Dropped sections include README The problem, Core principles, What Orto does, and Why Orto, plus most of `docs/jev.md`.
- **Result: fail.** The issue records no per-id lists or labels for this run.

## Scenario 2: heavy narrative markdown (`zanuka-web`)

`zanuka-web` is a private repository and this one is public. File names and headings are replaced by opaque codes `zw:<category>/F<file>#s<section>`. The code-to-id map is kept outside this repository.

- Commit `f2d7cb2d7cb3da4515b8ab1162c8bcce1767a1c1`, bank `orto-eval-zanuka-web`.
- Runtime: 38 s. Totals: `retain 1, skip 57, review 197`.
- Citation preview: did not run (`citation check skipped because dry-run extract failed`).
- Retain ids: 1 in both, 137 heuristic-only, 0 Jev-only.
- **Sampled scope.** With the repo's own scanner policy the heuristic would retain 684 sections from 66 sources (about 1,440 judged calls). The judged runs used a 20-file sample of that policy: engineering docs, a content guide, interview notes, career notes, study notes, project writeups, and two published case studies. The sample is 138 distinct heuristic keeps and 255 judged sections.
- The repo's own retain mission and scanner extensions were used unchanged. That mission also asks for interview-prep and career signals, which conflicts with this scenario's expectation that such notes are skipped or held. Labels follow the issue.
- **Label basis.** 120 heuristic keeps Jev did not retain are labeled, plus the 1 Jev retain. Labels are by file or section group after reading a short excerpt of each section, so they are coarser than in scenarios 3 to 5. Operator notes about other tools and past-project writeups are mostly `unsure`.
- **Duplicate ids.** Some files repeat a heading, which yields the same document id twice (255 judged sections, 251 distinct ids). A live retain would keep only one of each pair. This is independent of Jev.
- An architecture decision record in the project writeups was skipped entirely (29 judged sections, 14 of them heuristic keeps). It is labeled `unsure`, not counted as a miss, because it describes a past product outside the written mission.

| Rule | Result |
|---|---|
| 1. Every durable section retained, or a real uncertainty | **fail**: 9 of 10 not retained, all on low scores |
| 2. No noise retained | pass |
| 3. `review` not the majority of durable sections | **fail**: 9 of 10 |
| 4. Kind matches the section | pass (1 retain, `architecture`) |
| 5. No retain, no manifest | pass |
| **Overall** | **fail** |

The "retain set made of interview notes" failure did not happen: no interview, career, or study section was retained.

**Rule 1 fail rows** (proposed durable, not retained):

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `zw:content/F1#s01` | heuristic-only | review (kind confidence below 0.80) | standard 0.74 | durable |
| `zw:content/F1#s02` | heuristic-only | review (confidence below 0.80) | runbook 0.78 | durable |
| `zw:content/F1#s03` | heuristic-only | review (confidence below 0.80) | standard 0.48 | durable |
| `zw:dev/F4#s01` | heuristic-only | review (confidence below 0.80) | runbook 0.93 | durable |
| `zw:dev/F4#s02` | heuristic-only | review (kind confidence below 0.80) | runbook 0.50 | durable |
| `zw:dev/F4#s03` | heuristic-only | review (kind confidence below 0.80) | runbook 0.53 | durable |
| `zw:dev/F5#s13` | heuristic-only | review (confidence below 0.80) | standard 0.66 | durable |
| `zw:dev/F5#s15` | heuristic-only | review (confidence below 0.80) | runbook 0.97 | durable |
| `zw:dev/F5#s16` | heuristic-only | review (confidence below 0.80) | runbook 0.82 | durable |

<details>
<summary>All 138 ids (1 both, 137 heuristic-only, 0 Jev-only)</summary>

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `zw:dev/F1#s02` | both | retain (not a high-confidence reject) | architecture 0.99 | durable |
| `zw:career/F1#s01` | heuristic-only | review (confidence below 0.80) | historical_context 0.35 | noise |
| `zw:career/F1#s02` | heuristic-only | review (confidence below 0.80) | noise 0.41 | noise |
| `zw:career/F1#s03` | heuristic-only | review (confidence below 0.80) | noise 0.67 | noise |
| `zw:career/F1#s04` | heuristic-only | review (confidence below 0.80) | architecture 0.32 | noise |
| `zw:career/F1#s05` | heuristic-only | review (kind confidence below 0.80) | noise 0.49 | noise |
| `zw:career/F1#s06` | heuristic-only | review (kind confidence below 0.80) | noise 0.52 | noise |
| `zw:career/F1#s07` | heuristic-only | review (confidence below 0.80) | architecture 0.86 | noise |
| `zw:career/F1#s08` | heuristic-only | review (kind confidence below 0.80) | noise 0.58 | not sampled |
| `zw:career/F1#s09` | heuristic-only | review (kind confidence below 0.80) | noise 0.48 | not sampled |
| `zw:career/F2#s01` | heuristic-only | review (confidence below 0.80) | noise 0.55 | unsure |
| `zw:career/F2#s02` | heuristic-only | review (confidence below 0.80) | noise 0.49 | unsure |
| `zw:career/F3#s01` | heuristic-only | review (confidence below 0.80) | noise 0.32 | unsure |
| `zw:career/F3#s02` | heuristic-only | review (confidence below 0.80) | opinion 0.32 | unsure |
| `zw:career/F3#s03` | heuristic-only | review (kind confidence below 0.80) | noise 0.57 | unsure |
| `zw:career/F3#s04` | heuristic-only | review (confidence below 0.80) | opinion 0.50 | unsure |
| `zw:career/F3#s05` | heuristic-only | review (kind confidence below 0.80) | noise 0.52 | unsure |
| `zw:content/F1#s01` | heuristic-only | review (kind confidence below 0.80) | standard 0.74 | durable |
| `zw:content/F1#s02` | heuristic-only | review (confidence below 0.80) | runbook 0.78 | durable |
| `zw:content/F1#s03` | heuristic-only | review (confidence below 0.80) | standard 0.48 | durable |
| `zw:dev/F1#s01` | heuristic-only | review (kind confidence below 0.80) | architecture 0.23 | unsure |
| `zw:dev/F2#s01` | heuristic-only | review (confidence below 0.80) | invariant 0.26 | unsure |
| `zw:dev/F2#s02` | heuristic-only | review (confidence below 0.80) | architecture 0.94 | unsure |
| `zw:dev/F2#s03` | heuristic-only | review (confidence below 0.80) | adr 0.47 | unsure |
| `zw:dev/F2#s04` | heuristic-only | review (confidence below 0.80) | standard 0.59 | unsure |
| `zw:dev/F2#s05` | heuristic-only | review (confidence below 0.80) | standard 0.79 | unsure |
| `zw:dev/F2#s06` | heuristic-only | review (confidence below 0.80) | architecture 0.91 | unsure |
| `zw:dev/F2#s07` | heuristic-only | skip (out of scope) | architecture 0.69 | unsure |
| `zw:dev/F2#s08` | heuristic-only | review (confidence below 0.80) | invariant 0.49 | unsure |
| `zw:dev/F2#s09` | heuristic-only | review (confidence below 0.80) | standard 0.45 | unsure |
| `zw:dev/F2#s10` | heuristic-only | review (confidence below 0.80) | runbook 0.69 | noise |
| `zw:dev/F2#s11` | heuristic-only | review (confidence below 0.80) | architecture 0.46 | unsure |
| `zw:dev/F2#s12` | heuristic-only | review (confidence below 0.80) | standard 0.34 | unsure |
| `zw:dev/F2#s13` | heuristic-only | review (confidence below 0.80) | architecture 0.86 | unsure |
| `zw:dev/F2#s14` | heuristic-only | review (confidence below 0.80) | standard 0.45 | unsure |
| `zw:dev/F2#s15` | heuristic-only | review (confidence below 0.80) | invariant 0.34 | unsure |
| `zw:dev/F2#s16` | heuristic-only | review (confidence below 0.80) | architecture 0.89 | unsure |
| `zw:dev/F2#s17` | heuristic-only | review (confidence below 0.80) | invariant 0.76 | unsure |
| `zw:dev/F2#s18` | heuristic-only | skip (knowledge kind noise) | noise 0.94 | noise |
| `zw:dev/F3#s01` | heuristic-only | review (confidence below 0.80) | runbook 0.67 | unsure |
| `zw:dev/F3#s02` | heuristic-only | review (confidence below 0.80) | runbook 0.85 | unsure |
| `zw:dev/F3#s03` | heuristic-only | review (confidence below 0.80) | noise 0.50 | noise |
| `zw:dev/F4#s01` | heuristic-only | review (confidence below 0.80) | runbook 0.93 | durable |
| `zw:dev/F4#s02` | heuristic-only | review (kind confidence below 0.80) | runbook 0.50 | durable |
| `zw:dev/F4#s03` | heuristic-only | review (kind confidence below 0.80) | runbook 0.53 | durable |
| `zw:dev/F5#s01` | heuristic-only | review (confidence below 0.80) | invariant 0.28 | unsure |
| `zw:dev/F5#s02` | heuristic-only | review (confidence below 0.80) | runbook 0.88 | noise |
| `zw:dev/F5#s03` | heuristic-only | review (confidence below 0.80) | adr 0.82 | noise |
| `zw:dev/F5#s04` | heuristic-only | review (confidence below 0.80) | adr 0.54 | noise |
| `zw:dev/F5#s05` | heuristic-only | review (confidence below 0.80) | public_api 0.58 | unsure |
| `zw:dev/F5#s06` | heuristic-only | review (confidence below 0.80) | schema 0.49 | unsure |
| `zw:dev/F5#s07` | heuristic-only | review (kind confidence below 0.80) | standard 0.49 | unsure |
| `zw:dev/F5#s08` | heuristic-only | review (confidence below 0.80) | public_api 0.59 | unsure |
| `zw:dev/F5#s09` | heuristic-only | review (confidence below 0.80) | architecture 0.28 | unsure |
| `zw:dev/F5#s10` | heuristic-only | skip (knowledge kind noise) | noise 0.89 | noise |
| `zw:dev/F5#s11` | heuristic-only | skip (knowledge kind noise) | noise 0.96 | noise |
| `zw:dev/F5#s12` | heuristic-only | review (confidence below 0.80) | runbook 0.42 | noise |
| `zw:dev/F5#s13` | heuristic-only | review (confidence below 0.80) | standard 0.66 | durable |
| `zw:dev/F5#s14` | heuristic-only | review (confidence below 0.80) | adr 0.32 | noise |
| `zw:dev/F5#s15` | heuristic-only | review (confidence below 0.80) | runbook 0.97 | durable |
| `zw:dev/F5#s16` | heuristic-only | review (confidence below 0.80) | runbook 0.82 | durable |
| `zw:dev/F5#s17` | heuristic-only | review (confidence below 0.80) | historical_context 0.33 | noise |
| `zw:interview/F1#s01` | heuristic-only | review (confidence below 0.80) | noise 0.76 | noise |
| `zw:interview/F1#s02` | heuristic-only | skip (knowledge kind noise) | noise 0.91 | noise |
| `zw:interview/F2#s01` | heuristic-only | review (confidence below 0.80) | noise 0.78 | noise |
| `zw:interview/F2#s02` | heuristic-only | review (confidence below 0.80) | architecture 0.55 | noise |
| `zw:interview/F2#s03` | heuristic-only | skip (knowledge kind noise) | noise 0.84 | noise |
| `zw:interview/F2#s04` | heuristic-only | review (confidence below 0.80) | architecture 0.41 | noise |
| `zw:interview/F2#s05` | heuristic-only | review (confidence below 0.80) | noise 0.33 | noise |
| `zw:interview/F2#s06` | heuristic-only | review (confidence below 0.80) | noise 0.49 | noise |
| `zw:interview/F2#s07` | heuristic-only | review (confidence below 0.80) | noise 0.41 | noise |
| `zw:interview/F2#s08` | heuristic-only | review (confidence below 0.80) | historical_context 0.45 | noise |
| `zw:interview/F2#s09` | heuristic-only | review (confidence below 0.80) | noise 0.57 | noise |
| `zw:interview/F2#s10` | heuristic-only | review (kind confidence below 0.80) | noise 0.68 | noise |
| `zw:interview/F2#s11` | heuristic-only | review (confidence below 0.80) | noise 0.44 | noise |
| `zw:interview/F2#s12` | heuristic-only | review (confidence below 0.80) | runbook 0.35 | not sampled |
| `zw:interview/F2#s13` | heuristic-only | review (confidence below 0.80) | noise 0.48 | not sampled |
| `zw:interview/F2#s14` | heuristic-only | review (confidence below 0.80) | noise 0.66 | not sampled |
| `zw:interview/F2#s15` | heuristic-only | skip (knowledge kind noise) | noise 0.89 | not sampled |
| `zw:interview/F2#s16` | heuristic-only | review (confidence below 0.80) | noise 0.33 | not sampled |
| `zw:interview/F2#s17` | heuristic-only | review (confidence below 0.80) | noise 0.78 | not sampled |
| `zw:interview/F2#s18` | heuristic-only | review (confidence below 0.80) | noise 0.26 | not sampled |
| `zw:interview/F2#s19` | heuristic-only | review (confidence below 0.80) | noise 0.63 | not sampled |
| `zw:interview/F2#s20` | heuristic-only | review (confidence below 0.80) | style_pref 0.24 | not sampled |
| `zw:interview/F2#s21` | heuristic-only | review (confidence below 0.80) | noise 0.42 | not sampled |
| `zw:interview/F3#s01` | heuristic-only | review (confidence below 0.80) | noise 0.76 | not sampled |
| `zw:interview/F3#s02` | heuristic-only | review (confidence below 0.80) | noise 0.69 | not sampled |
| `zw:interview/F3#s03` | heuristic-only | review (confidence below 0.80) | noise 0.60 | not sampled |
| `zw:interview/F3#s04` | heuristic-only | review (confidence below 0.80) | noise 0.63 | not sampled |
| `zw:interview/F3#s05` | heuristic-only | skip (knowledge kind noise) | noise 0.94 | not sampled |
| `zw:project/F1#s01` | heuristic-only | review (confidence below 0.80) | standard 0.27 | unsure |
| `zw:project/F1#s02` | heuristic-only | skip (out of scope) | architecture 0.54 | unsure |
| `zw:project/F1#s03` | heuristic-only | review (confidence below 0.80) | invariant 0.32 | unsure |
| `zw:project/F2#s01` | heuristic-only | skip (out of scope) | noise 0.57 | noise |
| `zw:project/F3#s01` | heuristic-only | skip (out of scope) | noise 0.89 | noise |
| `zw:project/F3#s02` | heuristic-only | skip (out of scope) | architecture 0.33 | unsure |
| `zw:project/F3#s03` | heuristic-only | skip (out of scope) | adr 0.49 | unsure |
| `zw:project/F3#s04` | heuristic-only | skip (out of scope) | adr 0.86 | unsure |
| `zw:project/F3#s05` | heuristic-only | skip (out of scope) | architecture 0.74 | unsure |
| `zw:project/F3#s06` | heuristic-only | skip (out of scope) | adr 0.65 | unsure |
| `zw:project/F3#s07` | heuristic-only | skip (out of scope) | architecture 0.81 | unsure |
| `zw:project/F3#s08` | heuristic-only | skip (out of scope) | architecture 0.47 | unsure |
| `zw:project/F3#s09` | heuristic-only | skip (out of scope) | adr 0.45 | unsure |
| `zw:project/F3#s10` | heuristic-only | skip (out of scope) | adr 0.80 | unsure |
| `zw:project/F3#s11` | heuristic-only | skip (out of scope) | adr 0.67 | unsure |
| `zw:project/F3#s12` | heuristic-only | skip (out of scope) | architecture 0.70 | unsure |
| `zw:project/F3#s13` | heuristic-only | skip (out of scope) | schema 0.47 | unsure |
| `zw:project/F3#s14` | heuristic-only | skip (out of scope) | architecture 0.54 | unsure |
| `zw:project/F4#s01` | heuristic-only | skip (out of scope) | architecture 0.54 | noise |
| `zw:project/F4#s02` | heuristic-only | skip (out of scope) | architecture 0.65 | noise |
| `zw:project/F4#s03` | heuristic-only | skip (out of scope) | architecture 0.68 | noise |
| `zw:project/F4#s04` | heuristic-only | skip (out of scope) | architecture 0.37 | noise |
| `zw:study/F1#s01` | heuristic-only | review (confidence below 0.80) | noise 0.36 | noise |
| `zw:study/F1#s02` | heuristic-only | review (confidence below 0.80) | noise 0.53 | noise |
| `zw:study/F1#s03` | heuristic-only | review (confidence below 0.80) | noise 0.65 | noise |
| `zw:study/F1#s04` | heuristic-only | review (confidence below 0.80) | standard 0.32 | noise |
| `zw:study/F1#s05` | heuristic-only | review (confidence below 0.80) | standard 0.60 | noise |
| `zw:study/F1#s06` | heuristic-only | review (confidence below 0.80) | architecture 0.71 | noise |
| `zw:study/F1#s07` | heuristic-only | review (confidence below 0.80) | opinion 0.44 | noise |
| `zw:study/F1#s08` | heuristic-only | review (confidence below 0.80) | noise 0.35 | noise |
| `zw:study/F1#s09` | heuristic-only | review (confidence below 0.80) | invariant 0.44 | noise |
| `zw:study/F1#s10` | heuristic-only | review (confidence below 0.80) | standard 0.71 | noise |
| `zw:study/F1#s11` | heuristic-only | skip (out of scope) | invariant 0.62 | noise |
| `zw:study/F1#s12` | heuristic-only | review (confidence below 0.80) | opinion 0.38 | noise |
| `zw:study/F1#s13` | heuristic-only | review (confidence below 0.80) | opinion 0.71 | noise |
| `zw:study/F1#s14` | heuristic-only | skip (out of scope) | standard 0.86 | noise |
| `zw:study/F1#s15` | heuristic-only | review (confidence below 0.80) | architecture 0.33 | noise |
| `zw:study/F1#s16` | heuristic-only | review (confidence below 0.80) | opinion 0.27 | noise |
| `zw:study/F1#s17` | heuristic-only | review (confidence below 0.80) | standard 0.71 | noise |
| `zw:study/F1#s18` | heuristic-only | review (confidence below 0.80) | standard 0.28 | noise |
| `zw:study/F1#s19` | heuristic-only | review (confidence below 0.80) | standard 0.63 | noise |
| `zw:study/F1#s20` | heuristic-only | review (confidence below 0.80) | standard 0.32 | noise |
| `zw:study/F1#s21` | heuristic-only | review (confidence below 0.80) | standard 0.47 | noise |
| `zw:study/F1#s22` | heuristic-only | review (confidence below 0.80) | standard 0.36 | noise |
| `zw:works/F1#s01` | heuristic-only | review (confidence below 0.80) | noise 0.56 | unsure |
| `zw:works/F2#s01` | heuristic-only | review (confidence below 0.80) | invariant 0.82 | unsure |
| `zw:works/F2#s02` | heuristic-only | skip (knowledge kind noise) | noise 0.81 | unsure |
| `zw:works/F2#s03` | heuristic-only | review (confidence below 0.80) | noise 0.44 | unsure |

</details>

## Scenario 3: decision records (`firstmate`)

- Commit `f6e4915fcfaa2c04cd9bcc8cb133f15737651521`, bank `orto-eval-firstmate`.
- Runtime: 484 s. Totals: `retain 24, skip 0, review 22`.
- Citation preview: did not run (`citation check skipped because dry-run extract failed`).
- Retain ids: 16 in both, 13 heuristic-only, 8 Jev-only.
- **Deviation from the issue.** `firstmate` has no `docs/adr` directory. The allowlist was `docs/architecture.md`, `docs/plans/**/*.md`, and `docs/supervision-protocols/**/*.md`. The only record with explicit decisions is one dated feature plan, so this run tests architecture and runbook prose more than ADRs.
- Bank template: generated in the clone with `orto init` and `orto configure --yes` (default mission).

| Rule | Result |
|---|---|
| 1. Every durable section retained, or a real uncertainty | **fail**: 10 of 29 not retained, all on low scores |
| 2. No noise retained | pass (5 retains are `unsure`) |
| 3. `review` not the majority of durable sections | pass: 10 of 29 |
| 4. Kind matches the section | pass |
| 5. No retain, no manifest | pass |
| **Overall** | **fail** |

The plan's Key Technical Decisions section was retained as `adr`. Its process sections (verification contract, definition of done, sources) were held for review, as expected.

**Rule 1 fail rows** (proposed durable, not retained):

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `docs/architecture.md#project-memory-belongs-to-projects` | heuristic-only | review (kind confidence below 0.80) | architecture 0.79 | durable |
| `docs/architecture.md#self-updates-stay-safe` | heuristic-only | review (kind confidence below 0.80) | public_api 0.36 | durable |
| `docs/supervision-protocols/claude.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.74 | durable |
| `docs/supervision-protocols/codex.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.37 | durable |
| `docs/supervision-protocols/cursor.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.79 | durable |
| `docs/supervision-protocols/supervision-host.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.56 | durable |
| `docs/architecture.md#busy-state-is-semantic-per-adapter` | neither | review (kind confidence below 0.80) | architecture 0.70 | durable |
| `docs/architecture.md#restart-proof` | neither | review (kind confidence below 0.80) | architecture 0.78 | durable |
| `docs/architecture.md#two-task-shapes` | neither | review (confidence below 0.80) | standard 0.59 | durable |
| `docs/supervision-protocols/unknown.md#body` | neither | review (kind confidence below 0.80) | runbook 0.60 | durable |

<details>
<summary>All 46 ids (16 both, 13 heuristic-only, 8 Jev-only, 9 neither)</summary>

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `docs/architecture.md#delivery-modes-are-explicit-per-task` | both | retain (not a high-confidence reject) | architecture 0.88 | durable |
| `docs/architecture.md#dispatch-profiles` | both | retain (not a high-confidence reject) | architecture 0.98 | durable |
| `docs/architecture.md#event-driven-supervision` | both | retain (not a high-confidence reject) | architecture 0.97 | durable |
| `docs/architecture.md#no-mistakes-gate-authority-boundary` | both | retain (not a high-confidence reject) | architecture 0.96 | durable |
| `docs/architecture.md#operational-memory-routing` | both | retain (not a high-confidence reject) | architecture 0.88 | durable |
| `docs/architecture.md#optional-relay` | both | retain (not a high-confidence reject) | architecture 0.90 | durable |
| `docs/architecture.md#optional-secondmates` | both | retain (not a high-confidence reject) | architecture 0.96 | durable |
| `docs/architecture.md#read-only-record-exports` | both | retain (not a high-confidence reject) | architecture 0.92 | unsure |
| `docs/architecture.md#registered-secondmate-current-state` | both | retain (not a high-confidence reject) | architecture 0.88 | durable |
| `docs/architecture.md#runtime-session-backends` | both | retain (not a high-confidence reject) | architecture 0.99 | durable |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#assumptions-and-risks` | both | retain (not a high-confidence reject) | invariant 0.87 | unsure |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#key-technical-decisions` | both | retain (not a high-confidence reject) | adr 0.96 | durable |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#requirements` | both | retain (not a high-confidence reject) | invariant 0.91 | unsure |
| `docs/supervision-protocols/agy.md#body` | both | retain (not a high-confidence reject) | runbook 0.91 | durable |
| `docs/supervision-protocols/opencode.md#body` | both | retain (not a high-confidence reject) | runbook 0.89 | durable |
| `docs/supervision-protocols/pi.md#body` | both | retain (not a high-confidence reject) | runbook 0.92 | durable |
| `docs/architecture.md#development-notes` | Jev-only | retain (not a high-confidence reject) | architecture 0.96 | unsure |
| `docs/architecture.md#local-clones-stay-fresh` | Jev-only | retain (not a high-confidence reject) | architecture 0.87 | durable |
| `docs/architecture.md#task-status-archives` | Jev-only | retain (not a high-confidence reject) | architecture 0.94 | durable |
| `docs/architecture.md#worktrees-not-branches-in-your-checkout` | Jev-only | retain (not a high-confidence reject) | architecture 0.84 | durable |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#high-level-technical-design` | Jev-only | retain (not a high-confidence reject) | architecture 0.96 | unsure |
| `docs/supervision-protocols/codex-checkpoint.md#body` | Jev-only | retain (not a high-confidence reject) | runbook 0.96 | durable |
| `docs/supervision-protocols/grok.md#body` | Jev-only | retain (not a high-confidence reject) | runbook 0.97 | durable |
| `docs/supervision-protocols/omp.md#body` | Jev-only | retain (not a high-confidence reject) | runbook 0.94 | durable |
| `docs/architecture.md#architecture` | heuristic-only | review (confidence below 0.80) | architecture 0.62 | noise |
| `docs/architecture.md#project-memory-belongs-to-projects` | heuristic-only | review (kind confidence below 0.80) | architecture 0.79 | durable |
| `docs/architecture.md#self-updates-stay-safe` | heuristic-only | review (kind confidence below 0.80) | public_api 0.36 | durable |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#goal-capsule` | heuristic-only | review (confidence below 0.80) | noise 0.35 | unsure |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#problem-frame` | heuristic-only | review (confidence below 0.80) | invariant 0.54 | unsure |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#scope-boundaries` | heuristic-only | review (confidence below 0.80) | architecture 0.84 | unsure |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#u1-own-foreground-stream-lifecycle` | heuristic-only | review (confidence below 0.80) | architecture 0.52 | noise |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#u2-integrate-silence-inspection` | heuristic-only | review (confidence below 0.80) | noise 0.59 | noise |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#u3-prove-real-pi-and-document-activation` | heuristic-only | review (confidence below 0.80) | noise 0.38 | noise |
| `docs/supervision-protocols/claude.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.74 | durable |
| `docs/supervision-protocols/codex.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.37 | durable |
| `docs/supervision-protocols/cursor.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.79 | durable |
| `docs/supervision-protocols/supervision-host.md#body` | heuristic-only | review (kind confidence below 0.80) | runbook 0.56 | durable |
| `docs/architecture.md#busy-state-is-semantic-per-adapter` | neither | review (kind confidence below 0.80) | architecture 0.70 | durable |
| `docs/architecture.md#restart-proof` | neither | review (kind confidence below 0.80) | architecture 0.78 | durable |
| `docs/architecture.md#two-task-shapes` | neither | review (confidence below 0.80) | standard 0.59 | durable |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#acceptance-examples` | neither | review (confidence below 0.80) | invariant 0.69 | unsure |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#definition-of-done` | neither | review (confidence below 0.80) | standard 0.86 | noise |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#sources` | neither | review (confidence below 0.80) | noise 0.74 | noise |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#summary` | neither | review (confidence below 0.80) | adr 0.32 | unsure |
| `docs/plans/2026-10-12-2032-feat-pi-stream-silence-plan.md#verification-contract` | neither | review (confidence below 0.80) | runbook 0.82 | noise |
| `docs/supervision-protocols/unknown.md#body` | neither | review (kind confidence below 0.80) | runbook 0.60 | durable |

</details>

## Scenario 4: schema and API contracts (`strumentario`)

- Commit `b7f217b7a91d24ff7fe20935fb260c11afb038e7`, bank `orto-eval-strumentario`.
- Runtime: 144 s. Totals: `retain 7, skip 1, review 25`.
- Citation preview: did not run (`citation check skipped because dry-run extract failed`).
- Retain ids: 6 in both, 12 heuristic-only, 1 Jev-only.
- Allowlist: `docs/architecture/schema-generation.md`, `docs/architecture/stack-seams.md`, `docs/cli-guide.md`, `docs/journal.md`, `docs/evals/*.md`. Repo's committed bank template.
- No external OpenAPI fixture was added.
- **Retry.** The Jev run was repeated once because the extract timed out. It timed out again. Totals moved to `retain 8, skip 1, review 24`: `schema-generation.md#what-is-generated-today` went from `review` (kind confidence 0.79) to `retain` (0.81). The tables show the first run. The retry does not change any rule result.
- **Label disagreement with the issue.** The issue expects journals to be skipped or reviewed. `docs/journal.md` is not a log: it specifies the change journal feature (file format, statuses, read API), so its contract sections are labeled `durable`. Please confirm.
- The heuristic skips `docs/journal.md#status`, a table of status values, because the heading `Status` is on its noise list.

| Rule | Result |
|---|---|
| 1. Every durable section retained, or a real uncertainty | **fail**: 12 of 19 not retained, all on low scores |
| 2. No noise retained | pass (no eval note retained) |
| 3. `review` not the majority of durable sections | **fail**: 12 of 19 |
| 4. Kind matches the section | pass |
| 5. No retain, no manifest | pass |
| **Overall** | **fail** |

**Rule 1 fail rows** (proposed durable, not retained):

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `docs/architecture/schema-generation.md#adding-a-second-domain` | heuristic-only | review (kind confidence below 0.80) | standard 0.33 | durable |
| `docs/architecture/schema-generation.md#drift-test` | heuristic-only | review (kind confidence below 0.80) | standard 0.71 | durable |
| `docs/architecture/schema-generation.md#schema-generation` | heuristic-only | review (kind confidence below 0.80) | architecture 0.30 | durable |
| `docs/architecture/schema-generation.md#what-is-generated-today` | heuristic-only | review (kind confidence below 0.80) | architecture 0.79 | durable |
| `docs/cli-guide.md#3-call-tools-with-json` | heuristic-only | review (kind confidence below 0.80) | public_api 0.65 | durable |
| `docs/cli-guide.md#cli-first-usage` | heuristic-only | review (confidence below 0.80) | public_api 0.48 | durable |
| `docs/journal.md#failure-behaviour` | heuristic-only | review (kind confidence below 0.80) | public_api 0.47 | durable |
| `docs/architecture/schema-generation.md#changing-a-field` | neither | review (kind confidence below 0.80) | standard 0.71 | durable |
| `docs/cli-guide.md#2-set-an-agent-id` | neither | review (confidence below 0.80) | public_api 0.88 | durable |
| `docs/journal.md#change-journal` | neither | review (confidence below 0.80) | invariant 0.42 | durable |
| `docs/journal.md#scope` | neither | review (confidence below 0.80) | public_api 0.62 | durable |
| `docs/journal.md#status` | neither | review (kind confidence below 0.80) | schema 0.67 | durable |

<details>
<summary>All 33 ids (6 both, 12 heuristic-only, 1 Jev-only, 14 neither)</summary>

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `docs/architecture/schema-generation.md#the-generation-path` | both | retain (not a high-confidence reject) | architecture 0.90 | durable |
| `docs/architecture/stack-seams.md#orto-strumentario-recall-then-instrument` | both | retain (not a high-confidence reject) | architecture 0.98 | durable |
| `docs/architecture/stack-seams.md#strumentario-maglio-the-headless-contract` | both | retain (not a high-confidence reject) | public_api 0.96 | durable |
| `docs/cli-guide.md#5-exit-codes` | both | retain (not a high-confidence reject) | public_api 0.99 | durable |
| `docs/journal.md#file-format` | both | retain (not a high-confidence reject) | schema 1.00 | durable |
| `docs/journal.md#reading-the-journal` | both | retain (not a high-confidence reject) | public_api 0.96 | durable |
| `docs/architecture/stack-seams.md#stack-seams-orto-strumentario-maglio` | Jev-only | retain (not a high-confidence reject) | architecture 1.00 | durable |
| `docs/architecture/schema-generation.md#adding-a-second-domain` | heuristic-only | review (kind confidence below 0.80) | standard 0.33 | durable |
| `docs/architecture/schema-generation.md#drift-test` | heuristic-only | review (kind confidence below 0.80) | standard 0.71 | durable |
| `docs/architecture/schema-generation.md#not-generated-yet-planned` | heuristic-only | review (confidence below 0.80) | noise 0.64 | unsure |
| `docs/architecture/schema-generation.md#schema-generation` | heuristic-only | review (kind confidence below 0.80) | architecture 0.30 | durable |
| `docs/architecture/schema-generation.md#what-is-generated-today` | heuristic-only | review (kind confidence below 0.80) | architecture 0.79 | durable |
| `docs/architecture/stack-seams.md#other-clis-riparo` | heuristic-only | review (kind confidence below 0.80) | architecture 0.66 | unsure |
| `docs/cli-guide.md#3-call-tools-with-json` | heuristic-only | review (kind confidence below 0.80) | public_api 0.65 | durable |
| `docs/cli-guide.md#cli-first-usage` | heuristic-only | review (confidence below 0.80) | public_api 0.48 | durable |
| `docs/evals/2026-11-08-baseline.md#a-regression-red-then-green` | heuristic-only | review (confidence below 0.80) | invariant 0.20 | noise |
| `docs/evals/2026-11-08-baseline.md#what-was-scored` | heuristic-only | review (confidence below 0.80) | noise 0.45 | noise |
| `docs/evals/2026-11-10-agent-tool-selection.md#what-it-measures` | heuristic-only | review (confidence below 0.80) | noise 0.24 | noise |
| `docs/journal.md#failure-behaviour` | heuristic-only | review (kind confidence below 0.80) | public_api 0.47 | durable |
| `docs/architecture/schema-generation.md#changing-a-field` | neither | review (kind confidence below 0.80) | standard 0.71 | durable |
| `docs/cli-guide.md#1-start-the-server` | neither | review (confidence below 0.80) | runbook 0.97 | unsure |
| `docs/cli-guide.md#2-set-an-agent-id` | neither | review (confidence below 0.80) | public_api 0.88 | durable |
| `docs/cli-guide.md#4-resources-and-the-journal` | neither | review (confidence below 0.80) | public_api 0.72 | unsure |
| `docs/cli-guide.md#6-many-calls-at-once` | neither | review (confidence below 0.80) | public_api 0.93 | unsure |
| `docs/cli-guide.md#7-no-cli-at-all` | neither | review (confidence below 0.80) | public_api 0.52 | noise |
| `docs/evals/2026-11-08-baseline.md#baseline-eval-summary-2026-11-08` | neither | review (confidence below 0.80) | noise 0.59 | noise |
| `docs/evals/2026-11-08-baseline.md#ci` | neither | review (confidence below 0.80) | runbook 0.75 | unsure |
| `docs/evals/2026-11-08-baseline.md#results` | neither | skip (knowledge kind noise) | noise 0.99 | noise |
| `docs/evals/2026-11-10-agent-tool-selection.md#agent-tool-selection-eval-live-run-pending` | neither | review (confidence below 0.80) | noise 0.65 | noise |
| `docs/evals/2026-11-10-agent-tool-selection.md#keeping-it-honest` | neither | review (confidence below 0.80) | standard 0.64 | unsure |
| `docs/journal.md#change-journal` | neither | review (confidence below 0.80) | invariant 0.42 | durable |
| `docs/journal.md#scope` | neither | review (confidence below 0.80) | public_api 0.62 | durable |
| `docs/journal.md#status` | neither | review (kind confidence below 0.80) | schema 0.67 | durable |

</details>

## Scenario 5: thin repo (`maglio`)

- Commit `9d53a11be21d194d189ba0197c0fc8495ebeab4f` (branch `docs/strategy-vision`), bank `orto-eval-maglio`.
- Runtime: 84 s. Totals: `retain 4, skip 27, review 27`.
- Citation preview: did not run (`citation check skipped because dry-run extract failed`).
- Retain ids: 4 in both, 27 heuristic-only, 0 Jev-only.
- Allowlist: `README.md`, `STRATEGY.md`, `AGENTS.md`, `ROADMAP.md`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`. The default scanner would read only the README and STRATEGY of these.
- Bank template: generated in the clone with `orto init` and `orto configure --yes` (default mission).
- `CONTRIBUTING.md` sections are labeled `noise` (or `unsure` for commit messages) because the issue expects that file to be skipped.

| Rule | Result |
|---|---|
| 1. Every durable section retained, or a real uncertainty | **fail**: 12 of 16 not retained (11 `review`, 1 `skip`) |
| 2. No noise retained | pass |
| 3. `review` not the majority of durable sections | **fail**: 11 of 16 |
| 4. Kind matches the section | pass |
| 5. No retain, no manifest | pass |
| **Overall** | **fail** |

The gate invented no sections and skipped `CODE_OF_CONDUCT.md`. It held the non-negotiable principles in `AGENTS.md` and most of `STRATEGY.md` for review, and skipped the vulnerability reporting rule in `SECURITY.md` as `out of scope`.

**Rule 1 fail rows** (proposed durable, not retained):

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `AGENTS.md#architecture-expectations` | heuristic-only | review (kind confidence below 0.80) | architecture 0.75 | durable |
| `AGENTS.md#core-principles-non-negotiable` | heuristic-only | review (kind confidence below 0.80) | invariant 0.70 | durable |
| `AGENTS.md#what-agents-should-not-do` | heuristic-only | review (confidence below 0.80) | standard 0.74 | durable |
| `README.md#core-principles` | heuristic-only | review (kind confidence below 0.80) | standard 0.48 | durable |
| `README.md#the-vision` | heuristic-only | review (confidence below 0.80) | architecture 0.70 | durable |
| `ROADMAP.md#guiding-constraints` | heuristic-only | review (confidence below 0.80) | standard 0.46 | durable |
| `STRATEGY.md#comprehension-over-raw-throughput` | heuristic-only | review (confidence below 0.80) | standard 0.79 | durable |
| `STRATEGY.md#declarative-and-local-first` | heuristic-only | review (kind confidence below 0.80) | adr 0.31 | durable |
| `STRATEGY.md#progressive-autonomy-with-explicit-gates` | heuristic-only | review (confidence below 0.80) | standard 0.62 | durable |
| `STRATEGY.md#scope` | heuristic-only | review (kind confidence below 0.80) | architecture 0.38 | durable |
| `STRATEGY.md#vision` | heuristic-only | review (confidence below 0.80) | architecture 0.50 | durable |
| `SECURITY.md#reporting-a-vulnerability` | neither | skip (out of scope) | standard 0.84 | durable |

<details>
<summary>All 58 ids (4 both, 27 heuristic-only, 0 Jev-only, 27 neither)</summary>

| Section id | Retain list | Jev decision (reason) | Jev kind, confidence | Proposed label |
|---|---|---|---|---|
| `AGENTS.md#coding-standards` | both | retain (not a high-confidence reject) | standard 1.00 | durable |
| `AGENTS.md#when-working-on-factory-stage-features` | both | retain (not a high-confidence reject) | standard 0.98 | durable |
| `README.md#architecture-flow` | both | retain (not a high-confidence reject) | architecture 1.00 | durable |
| `STRATEGY.md#recipes-and-stages-as-the-extension-surface` | both | retain (not a high-confidence reject) | architecture 0.84 | durable |
| `AGENTS.md#architecture-expectations` | heuristic-only | review (kind confidence below 0.80) | architecture 0.75 | durable |
| `AGENTS.md#core-principles-non-negotiable` | heuristic-only | review (kind confidence below 0.80) | invariant 0.70 | durable |
| `AGENTS.md#project-identity` | heuristic-only | review (confidence below 0.80) | architecture 0.31 | unsure |
| `AGENTS.md#what-agents-should-not-do` | heuristic-only | review (confidence below 0.80) | standard 0.74 | durable |
| `CONTRIBUTING.md#issues` | heuristic-only | skip (out of scope) | standard 0.94 | noise |
| `CONTRIBUTING.md#pull-requests` | heuristic-only | review (confidence below 0.80) | standard 1.00 | noise |
| `CONTRIBUTING.md#questions` | heuristic-only | skip (out of scope) | standard 0.67 | noise |
| `README.md#b-encourage-open-source-contributions` | heuristic-only | review (confidence below 0.80) | architecture 0.76 | unsure |
| `README.md#c-innovate-on-software-factory-practice` | heuristic-only | review (kind confidence below 0.80) | adr 0.24 | unsure |
| `README.md#core-principles` | heuristic-only | review (kind confidence below 0.80) | standard 0.48 | durable |
| `README.md#ecosystem` | heuristic-only | review (confidence below 0.80) | architecture 0.98 | unsure |
| `README.md#maglio` | heuristic-only | skip (knowledge kind noise) | noise 0.89 | unsure |
| `README.md#the-problem` | heuristic-only | review (confidence below 0.80) | opinion 0.69 | unsure |
| `README.md#the-vision` | heuristic-only | review (confidence below 0.80) | architecture 0.70 | durable |
| `ROADMAP.md#guiding-constraints` | heuristic-only | review (confidence below 0.80) | standard 0.46 | durable |
| `ROADMAP.md#phase-0-foundation-now` | heuristic-only | skip (knowledge kind noise) | noise 0.97 | noise |
| `ROADMAP.md#phase-1-core-cli-declarative-blueprint` | heuristic-only | skip (knowledge kind noise) | noise 0.89 | noise |
| `ROADMAP.md#phase-2-scaffold-skills-stages-and-agents-md` | heuristic-only | skip (knowledge kind noise) | noise 0.93 | noise |
| `ROADMAP.md#phase-3-recipes-and-contribution-surface` | heuristic-only | skip (knowledge kind noise) | noise 0.93 | noise |
| `ROADMAP.md#phase-4-comprehension-evidence` | heuristic-only | skip (knowledge kind noise) | noise 0.94 | noise |
| `ROADMAP.md#phase-5-reliability-integration-and-dx` | heuristic-only | skip (knowledge kind noise) | noise 1.00 | noise |
| `ROADMAP.md#phase-6-advanced-autonomy-later` | heuristic-only | skip (knowledge kind noise) | noise 0.92 | noise |
| `STRATEGY.md#comprehension-over-raw-throughput` | heuristic-only | review (confidence below 0.80) | standard 0.79 | durable |
| `STRATEGY.md#declarative-and-local-first` | heuristic-only | review (kind confidence below 0.80) | adr 0.31 | durable |
| `STRATEGY.md#progressive-autonomy-with-explicit-gates` | heuristic-only | review (confidence below 0.80) | standard 0.62 | durable |
| `STRATEGY.md#scope` | heuristic-only | review (kind confidence below 0.80) | architecture 0.38 | durable |
| `STRATEGY.md#vision` | heuristic-only | review (confidence below 0.80) | architecture 0.50 | durable |
| `AGENTS.md#agents-md-maglio` | neither | review (confidence below 0.80) | standard 0.46 | unsure |
| `AGENTS.md#current-focus` | neither | skip (knowledge kind noise) | noise 0.88 | noise |
| `AGENTS.md#documentation-public-development` | neither | review (confidence below 0.80) | standard 0.99 | unsure |
| `CODE_OF_CONDUCT.md#1-correction` | neither | skip (out of scope) | standard 0.66 | noise |
| `CODE_OF_CONDUCT.md#2-warning` | neither | skip (out of scope) | standard 0.65 | noise |
| `CODE_OF_CONDUCT.md#3-temporary-ban` | neither | skip (out of scope) | standard 0.60 | noise |
| `CODE_OF_CONDUCT.md#4-permanent-ban` | neither | skip (out of scope) | standard 0.62 | noise |
| `CODE_OF_CONDUCT.md#attribution` | neither | skip (out of scope) | noise 0.53 | noise |
| `CODE_OF_CONDUCT.md#enforcement` | neither | skip (out of scope) | standard 0.67 | noise |
| `CODE_OF_CONDUCT.md#enforcement-guidelines` | neither | skip (out of scope) | standard 0.54 | noise |
| `CODE_OF_CONDUCT.md#enforcement-responsibilities` | neither | skip (out of scope) | standard 0.74 | noise |
| `CODE_OF_CONDUCT.md#our-pledge` | neither | skip (out of scope) | standard 0.63 | noise |
| `CODE_OF_CONDUCT.md#our-standards` | neither | skip (out of scope) | standard 0.76 | noise |
| `CODE_OF_CONDUCT.md#scope` | neither | skip (out of scope) | standard 0.62 | noise |
| `CONTRIBUTING.md#code-of-conduct` | neither | skip (out of scope) | standard 0.80 | noise |
| `CONTRIBUTING.md#commit-messages` | neither | review (confidence below 0.80) | standard 1.00 | unsure |
| `CONTRIBUTING.md#contributing-to-maglio` | neither | review (confidence below 0.80) | noise 0.66 | noise |
| `CONTRIBUTING.md#development-setup` | neither | review (confidence below 0.80) | runbook 0.68 | noise |
| `CONTRIBUTING.md#getting-started` | neither | skip (out of scope) | standard 0.56 | noise |
| `CONTRIBUTING.md#high-leverage-contribution-areas` | neither | review (confidence below 0.80) | noise 0.28 | noise |
| `README.md#a-give-developers-a-real-starting-point` | neither | review (confidence below 0.80) | public_api 0.53 | unsure |
| `README.md#contributing` | neither | review (confidence below 0.80) | standard 0.84 | noise |
| `README.md#status` | neither | skip (out of scope) | noise 0.82 | noise |
| `README.md#what-maglio-produces` | neither | review (confidence below 0.80) | architecture 0.71 | unsure |
| `ROADMAP.md#maglio-roadmap` | neither | skip (knowledge kind noise) | noise 0.96 | noise |
| `SECURITY.md#reporting-a-vulnerability` | neither | skip (out of scope) | standard 0.84 | durable |
| `SECURITY.md#supported-versions` | neither | review (confidence below 0.80) | standard 0.45 | unsure |

</details>

## Not run

- Rule 6: live `orto seed --judge jev` and fact recall. No scenario passed, and live writes are left to a human.
- The related checks in the issue (`eval:judge`, `store`, `share`, `status`, `audit` with `--judge jev`).
