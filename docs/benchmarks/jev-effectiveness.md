# Jev effectiveness: when `--judge jev` helps

**Audience:** developers, platform engineers, and orgs deciding whether to enable Orto's opt-in Jev judge.
**Issues:** [#103](https://github.com/zanuka/orto/issues/103) (MCP usefulness), [#102](https://github.com/zanuka/orto/issues/102) (seed scorecards).
**As of:** 6 December 2026.
**Related:** [benchmarks index](./README.md), [seed scorecards](../jev-seed-scorecards.md), [Phase 0/1 findings](../jev-103-phase0-findings.md), [benefits and costs](../jev-benefits-and-costs.md), [product rule](../jev.md).

## Verdict (read this first)

| Claim | Result | Evidence |
|---|---|---|
| Use Jev-alone at default confidence **0.80** as the retain keep gate | **No** | Five #102 scorecard repos + zanuka-web Phase 1 (needed coverage 2/124) |
| Heuristic edited by every confident Jev skip | **No** | Drops MCP-needed project ADRs (`out of scope`) |
| Mission-aware edit (only noise / ephemeral / PII / secret skips) | **Not yet** | Keeps ~98% needed coverage; study share only -1.9pp (fails >=20% noise bar). Phase 2 live MCP A/B not run |
| Mental-model catalog propose | **Opt-in yes** | Negative mission filter worked; proposals stay generic vs tailored templates |
| Filled mental models improve playbook answers | **Only when grounded** | Echo-loop until `exclude_mental_models: true` ([#134](https://github.com/zanuka/orto/issues/134)); then 14/14 `orto` models grounded |
| Cost of judging a mid-size docs dry-run | **Cents** | About $0.004 to $0.030 estimated input tokens on #102 scenarios |

**Bottom line for teams:** keep the offline heuristic as the default retain path. Turn on `--judge jev` for assist roles (propose-adopt, budget ranking, audit annotation, confident noise skips that teach the heuristic). Do not expect default `--judge jev` seed to improve MCP answer quality by 20% out of the box. That bar was not met.

## What we measured

The test that matters for #103 is not "does Jev agree with the heuristic" or "does Jev agree with a durability label."
A fact earns a place when an agent needs it for a real task.

Method in short:

1. **Phase 0:** grade MCP probes on a heuristic-only live bank (zanuka-web).
2. **Phase 0.5:** structural mental models + Jev catalog propose (no Jev-authored prose).
3. **Phase 1:** offline retain variants vs a needed section set derived from those probes.
4. **Phase 2:** live fresh-bank MCP A/B only for variants that pass Phase 1. **No variant cleared the bar, so Phase 2 was not run.**

Multi-repo dry-run precision/recall for Jev-alone is in [jev-seed-scorecards.md](../jev-seed-scorecards.md).

## Metrics teams can cite

### 1. Jev-alone is precise and sparse

Across five dry-run scenarios (#102):

| Scenario | Retain | Skip | Review | Durable recall bar |
|---|---:|---:|---:|---|
| Product markdown (`orto`) | 15 | 8 | 141 | fail |
| Narrative sample (`zanuka-web`) | 1 | 57 | 197 | fail |
| Decision records (`firstmate`) | 24 | 0 | 22 | fail |
| Schema / contracts (`strumentario`) | 7 | 1 | 25 | fail |
| Thin repo (`maglio`) | 4 | 27 | 27 | fail |

Shared pattern: **no proposed-noise section was retained** (precision held). Needed durable sections mostly fell to low-confidence `review` or skip (recall failed).

On the full zanuka-web Phase 1 corpus (heuristic keep 669 unique ids, needed set 124):

| Variant | Keep size | Needed coverage | Study share | Phase 1 |
|---|---:|---:|---:|---|
| Heuristic | 669 | 124/124 (100%) | 42.3% | Baseline |
| Jev 0.80 alone | 4 | 2/124 (1.6%) | 0% | Out |
| Heuristic + all confident skips | 516 | 92/124 (74%) | 39.1% | Out |
| Heuristic + mission-aware skips only | 607 | 121/124 (97.6%) | 40.4% | No 20% noise win |

### 2. MCP baseline (heuristic bank)

Fifteen zanuka-web probes graded against in-repo gold (working bank read-only for retain A/B):

| Grade | Count |
|---|---:|
| pass | 7 |
| partial | 5 |
| fail | 2 |
| pollution (study-guide noise) | 1 |

Implication used in Phase 1: confident study skips align with the pollution probe; confident `out of scope` on project ADR paths would hurt answers agents already get via recall.

### 3. Mental-model propose (cheap, read-only)

`orto mental-model propose --judge jev --dry-run` on zanuka-web (~2.3s):

| Decision | Count | Notes |
|---|---:|---|
| propose (>= 0.80) | 4 | Generic catalog ids |
| review (< 0.80) | 5 | Includes `auth-and-identity` at 0.35 |
| skip (<= 0.20) | 0 | |

Negative check passed: Jev did not confidently propose auth or a public API surface for a static portfolio mission.

### 4. Grounded mental models (adjacent, not a Jev retain win)

On bank `orto`, 14/14 filled models were echo-grounded on peer mental models until Orto defaulted `trigger.exclude_mental_models: true`.
After refresh with exclude on: **14/14** grounded on facts/observations (0 echo-only).
Ship reference: [#134](https://github.com/zanuka/orto/issues/134) / PR [#157](https://github.com/zanuka/orto/pull/157).

### 5. Cost

Estimated TypeSafe input cost for #102 Jev dry-runs (list price $0.042 / M input tokens; output free):

| Scenario | Judged sections | Wall time | Est. tokens | Est. cost |
|---|---:|---:|---:|---:|
| zanuka-web sample | 255 | 38 s | 717k | $0.030 |
| firstmate | 46 | 484 s | 141k | $0.006 |
| strumentario | 33 | 144 s | 90k | $0.004 |
| maglio | 58 | 84 s | 152k | $0.006 |

Judging itself is cheap. Live Hindsight retain and mental-model refresh dominate wall time on local 7B hosts.
Full pricing contract: [jev-benefits-and-costs.md](../jev-benefits-and-costs.md).

## Recommended workflow

1. **Default seed:** `orto seed` (heuristic). Review with `--dry-run` before live retain.
2. **Optional Jev dry-run:** `orto seed --dry-run --judge jev` to inspect confident noise / ephemeral / PII skips. Do not replace the keep set with Jev-alone at 0.80.
3. **Allowlist / budget / audit:** use `--judge jev` on `store --propose-adopt`, `seed --budget N`, and `orto audit` when you want typed assist, still with human confirm on mutating apply paths.
4. **Mental models:** ship project-specific template models; run `mental-model propose --judge jev --dry-run` to filter bad catalog ids; create/update with `exclude_mental_models` (Orto default after #134); refresh when the LLM is quiet.
5. **Heuristic learning:** fold repeated confident study/ephemeral/PII skips into scanner / heuristic rules ([#104](https://github.com/zanuka/orto/issues/104) tracks a cheaper keep-and-connect control plane).

## What we are not claiming

- That enabling `--judge jev` on seed improved live MCP `reflect` / `recall` grades by >=20% (Phase 2 not run; no Phase 1 winner).
- That Jev authors better mental-model prose (it does not; Orto / Hindsight still fill models).
- That AI-proposed durable/noise labels in the scorecards are human-final (they are provisional).

## Closing note for #103

- **Retain assist:** no (no named variant met coverage + 20% noise/token cut).
- **Mental-model propose:** opt-in yes, with caveats (mission negatives good; prefer tailored templates).
- **Phase 2:** not required; deferred because Phase 1 had no winner.

Operator detail and probe tables: [jev-103-phase0-findings.md](../jev-103-phase0-findings.md).
