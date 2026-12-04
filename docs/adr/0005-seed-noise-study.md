# ADR-0005: Measuring seed noise before the next lever study

- **Date:** 2026-12-03
- **Status:** Proposed (implemented, run) — amended 2026-12-04 (result, threshold for a mean)

**[F]** observed, **[H]** hypothesis, **[I]** interpretation.

## Context

ADR-0004 read a difference of 3 resolved runs of 30 as an effect, because 2 had been seen without any lever change. Its amendment of 2026-12-02 asked for the noise to be measured before the next study. Two kinds of noise can move a cell's count; the s06 series (2026-12-03, [analysis](../../results/s06a-v7-baseline-qwen3-14b/s06a-v7-baseline-qwen3-14b-2026-12-03T0534/ANALYSIS.md)) measured the first:

- **Repeat noise: the same configuration and seeds, run again.**
  - **[F]** `s06a`/`s06d` (C1 S1 V2) and `s06b`/`s06c` (C1 S1 V0) agree on all 30 outcomes. They also agree with the v6 series `s04a` and `s05d` on all 30 outcomes.
  - **[F]** First answers differ only on T06/1000 and T08/1000, with the same outcome.
  - **[I]** Repeat noise is 0 of 30 at this setup.
  - **[I]** ADR-0004's reading that answers depend on the preceding calls does not hold: identical call sequences diverge on the same two runs.
- **Seed noise: the same configuration with other seeds.** Not measured. Every series so far used seeds 1000–1002.
  - **[I]** An effect seen between two cells is an effect for these three seeds. Another block of three seeds could give another count in each cell.
  - **[I]** C and S comparisons are unpaired (the prompts differ), so the seed noise of both cells adds up.
- **Where seed noise can come from.**
  - **[F]** At seeds 1000–1002, the only tasks whose 3 runs disagree are:

    | Cell | Tasks with split runs |
    |---|---|
    | C1 S1 V2 | T02 2/3, T04 2/3 |
    | C0 S0 V2 | T02 1/3, T10 2/3 |
    | C0 S1 V2 | T02 1/3, T04 2/3 |
    | C1 S0 V2 | T02 2/3, T10 1/3 |
    | Every V0 cell | none: T03 3/3, everything else 0/3 |

  - **[H]** Precomputed from those fractions, the standard deviation of a cell's count of 30 at V2 is about 1.15. Treating runs of different seeds as independent, that gives about 1.6 for an unpaired difference of two cells, and about 4 as twice that, rounded up. Three seeds are too few to trust this figure: a task at 0/3 or 3/3 can still have a probability that is not 0 or 1.

## Decision

1. **Two cells, six new seeds each, at V2.** C1 S1 and C0 S0, the two cells of P1, so the measurement covers the highest and the lowest V2 cell. Same model, host pin, ADL SHA, dataset, task order and record version 7 as `s06a`.

   | Series | Cell | Seeds |
   |---|---|---|
   | `s07a-seeds-c1s1-qwen3-14b` | C1 S1 V2 | 1003–1005 |
   | `s07b-seeds-c0s0-qwen3-14b` | C0 S0 V2 | 1003–1005 |
   | `s07c-seeds-c1s1-qwen3-14b` | C1 S1 V2 | 1006–1008 |
   | `s07d-seeds-c0s0-qwen3-14b` | C0 S0 V2 | 1006–1008 |

   - **Series of 3 seeds.** Each series covers 3 seeds, not 6, so that every block has the size of a study series and the battery gate applies between blocks.
   - **Alternating cells.** The cells alternate so that a drift over the night does not fall on one cell.
   - **Pooled seeds.** Seeds 1000–1002 come from `s06a` (C1 S1) and `s05c` (C0 S0, record version 6). Repeat noise is 0, so these blocks can be pooled with the new ones.
2. **No V0 and no V1 series.** At seeds 1000–1002, every V0 cell resolves T03 alone, and V1 resolves the same runs as V0 everywhere (ADR-0004 amendment). A paired V2 − V0 difference therefore carries the noise of its V2 side. **[H]** The V0 side is close to 0; it is not measured here.
3. **Measures, per cell, over seeds 1000–1008.**
   - **Per-task probability.** `p_t` is the resolved fraction of task t over its 9 runs.
   - **Model-based variance.** For a series of k seeds, the variance of the count is `Var = k · Σ_t p_t (1 − p_t)`, with k = 3 for comparison with ADR-0004.
   - **Empirical spread.** The three counts of the blocks 1000–1002, 1003–1005 and 1006–1008 are reported beside the model, as a check. Three values cannot estimate a variance on their own.
   - **Existing metric.** `resolution_stddev_across_seeds` is reported from `summary.json` for each series.
4. **Noise threshold, fixed now.**
   - **For an unpaired difference between two cells at k = 3:** `T = ceil(2 · sqrt(Var_A + Var_B))`. The variances come from the two measured cells. For a cell not measured here, the larger of the two is used.
   - **For a paired V2 − V0 difference:** `T = ceil(2 · sqrt(Var_V2))`, under Decision 2.
5. **What the result decides, fixed now.**
   - **ADR-0004.** Its verdicts are reread with T in an amendment. The original verdicts and thresholds stay as written; the amendment says which ones T changes. Under the precomputed [H] estimate (T ≈ 4):
     - P1 (+7) stays supported;
     - P3 (mean +3.5) falls to inconclusive;
     - P2 (+6, +2, +3) keeps no verdict of "all three ≥ threshold".
   - **The next study.** Its smallest supported difference is `max(3, T)`.
   - **When k = 3 is declared too small.** If T is more than 7, the largest difference seen in ADR-0004, then k = 3 cannot read the effects seen so far. The next study then sets its own k from the per-task variances, or adds tasks, before any prediction.
6. **Kept apart.** The two unstable runs (T06/1000, T08/1000) are not studied here. They are reported if they recur at the new seeds.

## Alternatives Considered

- **All four cells with six new seeds** (8 series, about 9 hours). Two nights for a variance that the two extreme cells already bound. Rejected; C0 S1 and C1 S0 take the larger of the two variances.
- **One cell, twelve new seeds** (about 5 hours). It gives better estimates of `p_t`, but for one cell only. P1 compares two cells, and C0 S0 splits other tasks (T10). Rejected.
- **Repeating seeds 1000–1002 more times.** s06 shows this gives the same outcomes: it measures nothing more. Rejected.
- **New tasks instead of new seeds.** New tasks would raise the power of the next study more, but they would not tell how much the counts already read move. They change the dataset digest and need new baselines. This remains the likely next step, after this ADR.
- **A significance test instead of a threshold** (for example, a permutation test over seeds). With 9 seeds per cell its power is low, and ADR-0004 already reads screening thresholds. The threshold is kept, and the test is reported beside it if it is cheap.

## Consequences

- ✅ Four series:

  | Series | Duration |
  |---|---|
  | C1 S1 V2 | about 75 min each, like `s06a` |
  | C0 S0 V2 | about 60 min each, like `s05c` |
  | **Total** | **about 4 h 30**, plus the waits to recharge to the battery gate |

- ✅ The rereading of ADR-0004 is fixed before the data, including the expected result.
- ⚠️ **9 seeds per task give a rough variance.** A task at 0/9 is counted as having no variance, although its probability can be about 0.1. T is therefore a lower bound, not an exact figure.
- ⚠️ **Assumed independence.** The seeds of one block are treated as independent across tasks and blocks. **[H]** Ollama does not tie the seed to the task; this is not tested.
- ⚠️ **One model, one host, temperature 0.7.** T applies to `qwen3:14b` at this setup only; another model needs its own measurement.
- ⚠️ **Mixed record versions.** C0 S0 at seeds 1000–1002 is v6 (`s05c`). For C1 S1, v6 and v7 gave the same outcomes on all 30 runs, but this has not been checked for C0 S0. If `s05c` turns out not to fit the new blocks, C0 S0 at 1000–1002 is rerun under v7, at about 60 minutes more.
- ⚠️ **The author knows the s05 results.** The precomputed T and its effect on ADR-0004 are written here to make that visible: an unexpected T changes the rereading in the direction the data give, not by choice.

## Amendment (2026-12-04): result, and the threshold for a mean of differences

**Context.** `s07a` to `s07d` ran on 2026-12-04, 07:08–11:31, on the clean tree 4233225 ([analysis](../../results/s07a-seeds-c1s1-qwen3-14b/s07a-seeds-c1s1-qwen3-14b-2026-12-04T1208/ANALYSIS.md)).

**Result.** Resolved of 30, per block of three seeds:

| Cell | 1000–1002 | 1003–1005 | 1006–1008 |
|---|---|---|---|
| C1 S1 V2 | 10 | 6 | 8 |
| C0 S0 V2 | 6 | 6 | 9 |

- **[F]** Only T02, T04 and T10 split across seeds; the seven other tasks give the same outcome at all 9 seeds. Σ p_t (1 − p_t) = 0.642 in both cells, so Var = 1.93 and SD = 1.39 for a count of 30 at k = 3.
- **[F]** T = ceil(2 · 1.96) = **4** for an unpaired difference, **3** for a paired V2 − V0 difference. The precomputed estimate (T ≈ 4) is confirmed; the variance is higher than estimated (1.93 against 1.33).
- **[F]** The SD of the three block counts (2.00 and 1.73) is above the binomial model, as expected when tasks at 0/9 are counted with no variance.
- **[I]** `s05c` (v6) fits its cell's v7 blocks (6 against 6 and 9); it is not rerun.

**Decision.**

1. **ADR-0004 is reread with the rule as written** (amendment of 2026-12-04 there), including P3, though P3 is a mean of two differences. The user decided this on 2026-12-04 (inventory Q10): changing the rule after the data would favour a prediction already known.
2. **For the next studies, a mean of m differences has its own threshold:** `T = ceil(2 · sqrt(Σ Var of the cells involved) / m)`, each cell counted once per difference it enters. Decision 4 stays the rule for a single difference.

**Consequences.**

- ⚠️ At k = 3 an unpaired difference of 4 is the size of the spread between blocks of one cell (C1 S1: 10, 6, 8). Only P1 (+7) clears it.
- ⚠️ All the seed noise comes from three tasks. **[H]** New tasks would raise the power more than new seeds.
