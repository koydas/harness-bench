# s05 — analysis of the C/S/V cells of ADR-0004 (qwen3:14b on Ollama)

Covers `s05a` (C0 S1 V2), `s05b` (C1 S0 V2), `s05c` (C0 S0 V2) and `s05d` (C1 S1 V0), against `s04a` (C1 S1 V2); then, after the `s05d` check failed, the live V0 and V1 series `s05e` to `s05k` (2026-12-02). **[F]** observed, **[H]** hypothesis, **[I]** interpretation.

## Verdict against the predictions fixed before the runs

| # | Verdict | Why |
|---|---|---|
| P1 (all on − all off) | **Supported**, mostly on JSON-escaping tasks | 10 − 3 = +7 (≥ +5), from T02, T04 and T10; +2 on the 18 other runs |
| P2 (V beyond C1 S1) | **Inconclusive**; the gains are JSON-escaping repair | +6, +2, +3: not ≥ +3 in all three. +1, +1, +1 on the 18 other runs |
| P3 (S) | **Supported by the rule**, on JSON-escaping tasks only | Mean +3.5 (≥ +3), from T04 and T10; 0 on the 18 other runs |
| P4 (C) | **Inconclusive** | Mean +0.5 (above 0, below +3) |

The P1 and P2 verdicts use the live V0 series (section "Live V0 and V1"). Before those ran, the derived V0 had been seen; the live V0 counts equal the derived ones in two cells of four and are 1 lower in the other two (C1 S1, C1 S0).

## The derivation is refused

- **[F]** Decision 2 requires `s05d` to give `s04a`'s first answers and the derived V0 outcomes in 30 of 30 runs. It gives 22 of 30 for both. **By the rule, V0 and V1 are run live in every cell**; no derived V0 or V1 is a result of this study.
- **[F]** The 22 runs with the same first answer have the same verdict. The 8 others are 6 runs with another answer (T01 seed 1002, T02 seed 1001, T05 seeds 1001 and 1002, T06 seed 1002, T08 seed 1002) and 2 runs without one (T09 seeds 1001 and 1002, model errors). Live V0 resolves 3 (T03 ×3), derived V0 4 (T02 seed 1001 lost).
- **[F]** s01, s02, s03 and s04a share 30 of 30 first answers. The 8 differences in s05d all follow a run in which `s04a` had made more than one call (8 of 22 such runs; 0 of the 8 others).
- **[H]** The answer depends on the server's state after the preceding calls (the prompt cache, for instance), not on the prompt and the seed alone. The earlier 30 of 30 would then come from an identical sequence of calls. Not tested in isolation; the V0 replay of one cell cannot tell a cache effect from another order effect.
- **[F]** The other check, V2 reproduced from its own series, gives the same outcome in every derivable run (30, 30, 28, 28). `bin/derive-v.mjs` is stricter: it compares transcripts, and it would fail on one run in each of s05a, s05b and s05c (T05), because the test feedback contains the random path of the grading copy (`/private/var/…/eval-grader-XXXXXX/…`).
- **[F]** `bin/derive-v.mjs` stops with an exception on a run that ended on a model error (s05b, s05c). The counts below come from an ad hoc script using the same functions.

## Resolved runs at V2 (live)

| | C1 S1 (s04a) | C0 S1 (s05a) | C1 S0 (s05b) | C0 S0 (s05c) |
|---|---|---|---|---|
| Resolved (of 30) | 10 | 9 | 6 | 6 |
| Without T04, T08, T09, T10 (of 18) | 5 | 4 | 5 | 4 |
| T02 / T03 / T04 / T10 (of 3 each) | 2 / 3 / 2 / 3 | 1 / 3 / 2 / 3 | 2 / 3 / 0 / 1 | 1 / 3 / 0 / 2 |
| Broken first answers | 14 of 30 | 15 of 30 | 11 of 28 | 14 of 29 |
| Accepted but wrong | 5 of 15 | 7 of 16 | 8 of 14 | 6 of 12 |
| Escalated | 15 | 14 | 14 | 16 |
| Model errors | 0 | 0 | 2 (T09) | 2 (T08, T09) |
| Retries repeated verbatim | 11 of 42 | 4 of 43 | 5 of 36 | 7 of 42 |
| Tokens in / out (thousands) | 518 / 103 | 357 / 104 | 314 / 85 | 205 / 92 |
| Wall time (min) | 74.0 | 70.5 | 68.1 | 60.2 |

A run that ended on a model error counts as not resolved (30 in the denominator). `SCORECARD.md` leaves it out: 6 of 28 = 0.214 for s05b and s05c.

### P3: S

- **[F]** S1 − S0 at V2: +4 (C1), +3 (C0); mean +3.5. Tasks behind it: T04 (+2 and +2) and T10 (+2 and +1); T02 is equal at both. The rule (≥ +3, at least 2 tasks) is met.
- **[F]** On the 18 runs without T04, T08, T09 and T10, S1 − S0 is **0 at C1 and 0 at C0**.
- **[F]** First answers: 14 and 15 broken at S1, 11 and 14 at S0. All T04 first answers are broken in all four cells. The S1 gain appears after feedback, not in the first answer.
- **[F]** ADL's generation prompts contain no instruction on JSON escaping (no "escape" or "valid JSON"; "backslash" only in the protected-path rule).
- **[I]** What P3 supports is "with test feedback, ADL's prompts help the model repair its broken JSON escaping on two tasks", not "S helps in general". ADR-0004 writes that relabelling for P2 only; it is applied here because the pattern is the same.
- **[F]** Sensitivity: the 4 model errors are all in the S0 cells. If all of them had been resolved, the mean would be +1.5 (inconclusive). T08 and T09 were resolved in 0 runs of the ten series s01 to s05, so this bound is not a likely case.
- **[I]** The result is at the threshold: at C0 the difference is exactly 3.

### P4: C

- **[F]** C1 − C0 at V2: +1 (S1), 0 (S0); mean +0.5, from T02 (+1 at S1 and at S0) and T10 (−1 at S0). T06 has the same first answers at C0 and C1, as expected (same prompt).
- **[F]** Cost: +160 k and +110 k input tokens over the C0 cells (S1 and S0).
- **[I]** Inconclusive, as ADR-0004 says of a low-power bench. It is not a result against C.

## Exploratory: derived V0 and V1 (not results, kept as written before the live runs)

| | C1 S1 | C0 S1 | C1 S0 | C0 S0 |
|---|---|---|---|---|
| Derived V0 / V1 | 4 / 4 | 3 / 3 | 5 / 5 | 3 / 3 |
| V2 | 10 | 9 | 6 | 6 |
| V2 − V0, all / without the escaping tasks | +6 / +1 | +6 / +1 | +1 / 0 | +3 / +1 |
| Live V0 (`s05d`) | 3 (T03 ×3) | | | |

- **[I]** If the live V0 cells agree, P1 (10 − 3 = +7) is heading to "supported" and P2 (+6, +1, +3) to "inconclusive". Nothing is claimed from this table: the derivation failed its control, and the author has now seen these numbers before the live runs.
- **[F]** Derived V1 equals derived V0 in all four cells: a guard rejection alone recovered no run.

## Live V0 and V1 (2026-12-02)

Seven series, same configuration as the V2 cells except V, run one after another, each after the battery reached 35 % on AC.

| Resolved (of 30) | C1 S1 | C0 S1 | C1 S0 | C0 S0 |
|---|---|---|---|---|
| V0 (live) | 3 (`s05d`) | 3 (`s05e`) | 4 (`s05f`) | 3 (`s05g`) |
| V1 (live) | 3 (`s05h`) | 3 (`s05i`) | 4 (`s05j`) | 3 (`s05k`) |
| V2 (live) | 10 | 9 | 6 | 6 |
| V0 / V1 / V2 without T04, T08, T09, T10 (of 18) | 3 / 3 / 5 | 3 / 3 / 4 | 4 / 4 / 5 | 3 / 3 / 4 |
| Derived V0 (for comparison) | 4 | 3 | 5 | 3 |

- **[F]** At V0 and V1, every cell resolves T03 ×3, plus T02 seed 1000 at C1 S0. No run of T04 or T10 passes below V2.
- **[F]** Live V1 resolves exactly the runs live V0 resolves, in every cell: the guards recovered no run. V1 escalates 4, 4, 2 and 4 runs.
- **[F]** Accepted but wrong at V0: 25 of 28, 27 of 30, 24 of 28, 26 of 29; regressions 21, 24, 21, 23. At V2: no regression.
- **[F]** Model errors: T09 only (1 to 2 per series, except `s05e` and `s05i`: none), as `fetch failed` at 301 s or Ollama's token-repeat abort.
- **[F]** Paired first answers are not identical across V levels of one cell, although V does not change the first two messages: V0 = V2 in 22, 25, 23, 24 runs; V0 = V1 in 27, 27, 27, 28. This is the same order effect as in `s05d`.

### P1

- **[F]** C1 S1 V2 − C0 S0 V0 = 10 − 3 = **+7**, from T02 (+2), T04 (+2) and T10 (+3): supported by the rule (≥ +5, at least 2 tasks).
- **[F]** On the 18 runs without T04, T08, T09 and T10: 5 − 3 = +2 (T02 alone).
- **[I]** All levers on beat all levers off, and most of the gap is V repairing JSON escaping on T04 and T10. ADR-0004 applies that relabelling to P2 only; the decomposition is reported here for the same reason.

### P2

- **[F]** V2 − V0: +6 (C0 S1: T02, T04, T10), +2 (C1 S0: T02, T10), +3 (C0 S0: T02, T10). The rule "≥ +3 in all three" fails at C1 S0; "≤ +1 in two or more" does not hold: **inconclusive**.
- **[F]** Without the escaping tasks: +1, +1, +1. By Decision 7, the gains are reported as a repair of JSON escaping, not as a general effect of V.

## Defects of the bench found by these series

1. **[F]** `src/model.mjs` announces a 600 s timeout, but Node's `fetch` drops a response whose headers take over 300 s. Checked against a silent local server: `fetch failed`, `UND_ERR_HEADERS_TIMEOUT`, after 301.4 s. The 3 `fetch failed` runs (s05b T09 seeds 1000 and 1001, s05d T09 seed 1002) ended at 301.3 to 301.5 s.
   **[I]** At about 26 output tokens/s (s05c T08 seed 1000: 3677 tokens in 143 s), 8192 tokens take about 315 s: an answer that runs to the cap cannot be recorded on this host, and `finish_reason: length` cannot be seen. All recorded calls of the four series (236) finish with `stop`.
2. **[F]** The 3 other model errors are Ollama's `prediction aborted, token repeat limit reached` (HTTP 500). s01 to s04c have none. **[H]** A degenerate answer, so a property of the model and the runtime, not of the bench.
3. **[F]** Test feedback can contain the random path of the grading copy (s04c, s05a, s05b, s05c: one T05 run each): the model then reads a different text in every replay. ADR-0002 meant the paths to be relative to the copy.
4. **[F]** `bin/derive-v.mjs` crashes on a model-error run.

None is fixed: each would change what is sent or recorded during the study.

## Controls

- **[F]** Every run of the four series has high-performance and AC power at start and end; record version 6, ADL `b3ca40262c4d`, clean. 30 records per series. No regression and no tampering at V2; 21 regressions of 30 in `s05d` (V0).
- **[F]** Each series waited for 40 % of battery before starting, with the model idle between series (2 to 8 min of waiting inside the chain).
- **[F]** The model-error runs are recorded with no answer, except s05c T08 seed 1000 (error at its second call).

## Not verified

- **[H]** The cause of the s05d divergence, and of the differing first answers between V levels of one cell.
- **[H]** The repositories are public and recent; a model may recall a fix.

## Proposed next steps (not done)

1. ~~Run V0 and V1 live in every cell.~~ Done 2026-12-02 (`s05e` to `s05k`).
2. Amend ADR-0004 with this result.
3. After the study, not during it: fix defects 1, 3 and 4 in a new record version, and measure the run-to-run noise (the same cell with a different preceding sequence of calls). The ≥ 3 thresholds assumed it was small.
