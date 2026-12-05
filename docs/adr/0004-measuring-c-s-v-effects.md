# ADR-0004: Measuring the effects of C, S and V on one model

- **Date:** 2026-11-30
- **Status:** Proposed (implemented, run) — amended 2026-12-02 (result), 2026-12-04 (verdicts reread with the seed-noise threshold)

**[F]** observed, **[H]** hypothesis, **[I]** interpretation.

## Context

Every series so far ran with all levers on (C1 S1 V2, ADR-0002). The thesis needs the effect of each lever. The format is now fixed: `json` + `json_object` (ADR-0003, amendment 2026-11-30). This ADR fixes the plan, the measure and the predictions before any run with a lever off.

What is already known from `s04a` (C1 S1 V2, 10 of 30 resolved), and so cannot be predicted:

- **[F]** 4 of its 10 resolved runs pass at the first attempt (T02 seed 1001, T03 ×3). The other 6 (T02 seed 1000, T04 seeds 1000 and 1001, T10 ×3) were resolved after test feedback.
- **[F]** The first answers of those last 6 all fail the visible tests, which the oracle runs too, so V0 at C1 S1 resolves 4 runs plus at most those whose first answer was rejected by a guard alone and passes the oracle.
- **[F]** 5 of the 6 runs V recovers (T04, T10) had a first answer broken at a backslash inside a JSON string. **[I]** At C1 S1, V mostly repairs JSON escaping.
- **[F]** In s01 to s04a, T05, T06 and T07 fail in every run and T03 passes in every run. T06's answers are all rejected by the guards, which also reject the human fix: it is unlikely to pass at V ≥ 1 and may at V0.
- **[F]** T06 has no `context/` directory: C0 and C1 send it the same messages.
- **[F]** `s03` and `s04a` differ by 2 resolved runs with identical first answers and only another wording of the feedback. **[I]** A difference of 2 is within what the bench's own details move.

## Decision

1. **Four cells, run live at V2.** Same model, seeds, pinned host, ADL SHA, dataset, task order and feedback contract (v4):

   | Cell | Series | Status |
   |---|---|---|
   | C1 S1 | `s04a-json-qwen3-14b` | done |
   | C0 S1 | `s05a-c0s1-qwen3-14b` | to run |
   | C1 S0 | `s05b-c1s0-qwen3-14b` | to run |
   | C0 S0 | `s05c-c0s0-qwen3-14b` | to run |

2. **V0 and V1 are derived, not run.** V changes nothing in the first two messages, and a V1 run is a V2 run up to its first test feedback. So, from the transcripts of a V2 series:
   - **V0** submits the first answer, read leniently as `src/runner.mjs` does at V0;
   - **V1** submits the first answer the guards accept; a run whose three answers are all rejected submits none.

   A read-only script (`bin/derive-v.mjs`) regrades those answers with the same oracle, with no model call. Two checks decide whether the derivation is used:
   - deriving V2 from a series must reproduce every recorded outcome of that series (30 of 30);
   - one live V0 series at C1 S1 (`s05d-v0-qwen3-14b`) must give `s04a`'s first answers and the derived outcomes in 30 of 30 runs. If it does not, V0 and V1 are run live in every cell.

3. **The V contract is frozen.** No early stop on an answer identical to the one rejected: it is a separate experiment, and it would change V during a study of V.

4. **Records.** Every model call is recorded (`calls`: tokens, duration, `finish_reason`; `record_version: 6`): the ADR-0003 analysis lacked `finish_reason`, and a derived V level needs the tokens of its own calls. No message changes. `s04a` (version 5) stays comparable on outcomes; its tokens cannot be split by call, so no token count is given for its V0 and V1.

5. **Measures.** Primary: resolved runs of 30, per cell and V level. Reported beside it, always:
   - the same count without T04, T08, T09 and T10 (18 runs), because their first answers are damaged by JSON escaping (ADR-0003);
   - broken first answers (`bin/first-answers.mjs`), accepted-but-wrong runs, escalations, tokens;
   - the number of tasks, not runs, behind each difference: the k seeds of a task are not independent.

6. **Predictions, fixed before the runs.** Differences are in resolved runs of 30.

   | # | Claim | Supported if | Rejected if |
   |---|---|---|---|
   | P1 | All levers on beats all levers off: C1 S1 V2 − C0 S0 V0 | ≥ +5 (so C0 S0 V0 ≤ 5) | ≤ +2 |
   | P2 | V helps beyond C1 S1: V2 − V0 in the three new cells | ≥ +3 in all three | ≤ +1 in two or more |
   | P3 | S helps: mean of S1 − S0 at V2, at C0 and at C1 | ≥ +3 | ≤ 0 |
   | P4 | C helps: mean of C1 − C0 at V2, at S0 and at S1 | ≥ +3 | ≤ 0 |

   A supported claim must also come from at least 2 tasks; otherwise, and for anything in between, it is inconclusive. The smallest supported difference is 3 because 2 is already seen without any lever change (Context).

7. **Reading the result.** These thresholds screen effects; they are not a significance test (3 discordant pairs all in one direction give p = 0.25 on a sign test). A P2 gain that disappears on the 18 runs without T04, T08, T09 and T10 is reported as a repair of JSON escaping, not as a general effect of V.

## Alternatives Considered

- **One lever off at a time, five live series** (V1, V0, C0, S0, all off; about 4 h 15). Same cost as this plan, without the interactions or V1 in three of the four cells. Rejected.
- **The full 2 × 2 × 3 grid live** (12 cells). It costs about 8 hours to repeat first answers that are identical. Kept as the fallback of Decision 2.
- **More tasks first.** Only T01 and T02 can move among the 6 tasks JSON escaping does not touch, if T03, T05, T06 and T07 stay where they are. New tasks would raise the power more than more seeds. Not chosen here because it changes the dataset digest and needs a new baseline; it is the likely next step if the result is inconclusive.
- **More seeds.** Same tasks, correlated runs, linear cost. Rejected for now.

## Consequences

- ✅ 12 configurations for three live series of about 75 minutes and one of about 30: about 4 h 15 (extrapolated from `s04a`).
- ✅ V levels of one cell are exactly paired: they share their first answers.
- ⚠️ C and S comparisons are not paired: the prompts differ, so the first answers do.
- ⚠️ Low power. 9 runs (T05, T06, T07) have always failed and 3 (T03) always passed, at V ≥ 1. Only large effects can be read, and "no difference" is not "no effect".
- ⚠️ An S effect is "ADL's prompts", a C effect is "the context files of these tasks" (ADR-0002). V1's guards can reject correct patches (T06), so V2 − V0 can be negative on a task.
- ⚠️ M is not varied. These series cannot test prediction 1 of the programme (C/S/V matter more than M) or prediction 2 (small model with levers against a frontier model without); they give the C/S/V side of both.
- ⚠️ The author of the predictions knows the C1 S1 results above. P2 excludes that cell for this reason; P1 does not, so only its C0 S0 V0 side is a prediction.

## Amendment (2026-12-02): result

**Context.** The four V2 cells and the live V0 check ran on 2026-12-01; the live V0 and V1 series of every cell on 2026-12-02 ([analysis](../../results/s05c-c0s0-qwen3-14b/s05c-c0s0-qwen3-14b-2026-12-01T0901/ANALYSIS.md)).

**Decision 2 applied: the derivation is refused.** `s05d` gave `s04a`'s first answers and the derived outcomes in 22 of 30 runs. V0 and V1 were run live in every cell (`s05e` to `s05k`). The 8 differences all follow a run in which `s04a` made more than one call: the answer depends on the preceding calls, not on the prompt and the seed alone (hypothesis: server state).

**Result.** Resolved of 30 (V0 / V1 / V2): C1 S1 3 / 3 / 10, C0 S1 3 / 3 / 9, C1 S0 4 / 4 / 6, C0 S0 3 / 3 / 6.

| # | Verdict | Without T04, T08, T09, T10 |
|---|---|---|
| P1 | Supported: +7, from T02, T04, T10 | +2 |
| P2 | Inconclusive: +6, +2, +3; reported as JSON-escaping repair (Decision 7) | +1, +1, +1 |
| P3 | Supported: mean +3.5, from T04 and T10 only | 0 |
| P4 | Inconclusive: mean +0.5 | — |

**Consequences.**

- ⚠️ Every supported effect rests on T04 and T10, whose first answers JSON escaping damages. On the 18 other runs no difference reaches the threshold.
- ⚠️ V1 resolves the same runs as V0 in all four cells: the guards recovered no run.
- ⚠️ First answers vary with the preceding sequence of calls, so the noise between series is larger than the difference of 2 the thresholds assumed. It must be measured before the next study.
- ⚠️ Defects found, not fixed during the study: Node's `fetch` drops a response after 300 s although 600 s is set (an answer that runs to `max_tokens` cannot be recorded); test feedback can contain the random path of the grading copy; `bin/derive-v.mjs` crashes on a model-error run.

## Amendment (2026-12-04): verdicts reread with the seed-noise threshold

**Context.** ADR-0005 measured seed noise in C1 S1 and C0 S0 at V2 over seeds 1000–1008 ([analysis](../../results/s07a-seeds-c1s1-qwen3-14b/s07a-seeds-c1s1-qwen3-14b-2026-12-04T1208/ANALYSIS.md)). Unpaired threshold T = 4, paired V2 − V0 threshold 3. The verdicts of the 2026-12-02 amendment stay as written; this amendment says which ones T changes.

**Decision.** T is applied as ADR-0005 Decision 5 wrote it, including to P3, which is a mean of two differences. The user decided this on 2026-12-04 (inventory Q10).

| # | 2026-12-02 verdict | Threshold | Reread |
|---|---|---|---|
| P1 | Supported, +7 | 4 | Supported |
| P2 | Inconclusive, +6 / +2 / +3 | 3 (paired) | Inconclusive |
| P3 | Supported, mean +3.5 | 4 | **Inconclusive** |
| P4 | Inconclusive, mean +0.5 | 4 | Inconclusive |

**Consequences.**

- ⚠️ P1 is the only supported claim. It rests on T02, T04 and T10, and on the 18 runs without T04, T08, T09 and T10 it is +2.
- ⚠️ Alternative reading, not applied: the mean of two differences over four cells at the measured variance has a threshold of 3, under which P3 stays supported. It is recorded because the rule was fixed for one difference; ADR-0005 is amended for the next studies.
- ⚠️ At seeds 1003–1008 the S effect's two tasks are resolved about as often in C0 S0 as in C1 S1 (T04 2 against 1, T10 2 against 2). This is not a measure of S, which needs S0 and S1 at the same C.
