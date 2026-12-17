# Proposal: is gpt-oss:20b better than qwen3:14b at C1 S1 V2? (noise study, fixed before the data)

**Status:** written 2026-12-17 05:55 UTC, before `s09b` and `s09c` ran. Run by Claude overnight at the owner's
request ("run all the tests you want"). Nothing here is committed without the owner's approval.

**On that precedence:** this proposal was first committed in the same commit as the data and the Result below
(e1d9634). Git cannot show that the rule came before the data: only the date written above attests it. What limits
the risk of a rule tuned after the fact is its form: the decision rule is the ADR-0005 threshold formula for a mean of
differences, with no free parameter, and the minimum difference of 3 is ADR-0005's own.

**Result (2026-12-17, 07:02 UTC):** blocks 13, 12, 14 against 10, 6, 8. Mean difference +5.0, T = 3: **supported**.
Most of the gain is on the four JSON-escaping tasks. Analysis:
[results/s09c-seeds-gpt-oss-20b/…/ANALYSIS.md](../../results/s09c-seeds-gpt-oss-20b/s09c-seeds-gpt-oss-20b-2026-12-17T064105957Z/ANALYSIS.md).

**Origin:** `koydas/mac-llm-stack` ADR 0009, point 5: a specialist replaces the default only above the noise
threshold. `s09a` (gpt-oss:20b, 13/30) is descriptive only: its seed is not honoured and ADR-0005 is calibrated on
qwen3:14b.

Tags follow ADR-0005: **[F]** fact checked here, **[I]** inference, **[H]** hypothesis.

## What is known before the data

- **[F]** qwen3:14b, C1 S1 V2, three blocks of three seeds (s06a, s07a, s07c): **10, 6, 8** resolved of 30.
  Var = 1.93 for a count of 30 at k = 3 (ADR-0005 amendment).
- **[F]** gpt-oss:20b, same cell, `s09a` (seeds 1000-1002): **13** of 30.
- **[F]** On gpt-oss, the seed is not honoured at T=0.7 (check-seed, 3 distinct texts out of 3) but the output is
  fixed at T=0. **[I]** Each run is an independent sample; blocks are independent samples of the same distribution.
- **[F]** The configs differ in two things, not one: the model and `reasoning_effort` (`low` against `none`; gpt-oss
  cannot switch reasoning off). The comparison is "gpt-oss as served" against "qwen3 as served", not the model alone.
- **[I]** The author knows `s09a`. The rule below is written now so that it cannot be chosen after the data.

## Decision

1. **Two more gpt-oss blocks**, same config as `s09a` except the seed, run one after the other on the same host:

   | Series | Seeds (nominal) |
   |---|---|
   | `s09b-seeds-gpt-oss-20b` | 1003-1005 |
   | `s09c-seeds-gpt-oss-20b` | 1006-1008 |

   `s09a` is the third block. No new qwen3 block: its three blocks exist.
2. **Measures, per model, over 9 runs per task** (the ADR-0005 measures): `p_t`, `Var = 3 · Σ_t p_t (1 − p_t)`, the three
   block counts, and the per-task table.
3. **The comparison: the mean of the three block differences** (gpt-oss block − qwen3 block, blocks unpaired).
   Its threshold is the one ADR-0005 fixed for a mean of m differences on 2026-12-04:
   `T = ceil(2 · sqrt(3 · (Var_qwen + Var_gptoss)) / 3)`. As in ADR-0005 Decision 5, the smallest supported difference
   is `max(3, T)`.
   - **Supported:** mean difference ≥ `max(3, T)`.
   - **Not supported in the other direction:** mean difference ≤ −`max(3, T)`.
   - **Inconclusive** otherwise.
4. **What the verdict decides** (proposed to the owner, not applied): if supported, gpt-oss:20b becomes the measured
   candidate for the `code` profile of mac-llm-stack ADR 0009. If not, the profile stays on qwen3:14b.
5. **Reported beside the verdict, without deciding anything:** the failure kinds per model (SyntaxError feedbacks,
   test-file edits stopped by the guards), wall time and tokens.

## Limits known now

- **[I]** Pooling assumes the three gpt-oss blocks share one distribution. A drift during the night (thermal, Ollama
  cache) would break it. The host pin and the runner are recorded per run.
- **[I]** 9 runs per task give a rough variance; a task at 0/9 or 9/9 counts as having none (ADR-0005 Consequences).
- **[I]** The qwen3 blocks are from 2026-12-03 and 2026-12-04 (record version 7); the gpt-oss blocks are version 8,
  which only adds `runtime_state` and does not change any message.
