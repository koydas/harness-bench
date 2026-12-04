# s07a–d: seed noise in C1 S1 and C0 S0 at V2 (ADR-0005)

Markers: [F] observed fact, [H] hypothesis, [I] interpretation.

Runs: 2026-12-04, 07:08–11:31 local, AC power, high-performance, clean tree at 4233225 (record version 7). No battery wait was needed.
Seeds 1000–1002 come from `s06a` (C1 S1, v7) and `s05c` (C0 S0, v6), as ADR-0005 Decision 1 says.

## Counts per block of three seeds (resolved of 30)

| Cell | 1000–1002 | 1003–1005 | 1006–1008 | Total of 90 |
|---|---|---|---|---|
| C1 S1 V2 | 10 (`s06a`) | 6 (`s07a`) | 8 (`s07c`) | 24 |
| C0 S0 V2 | 6 (`s05c`) | 6 (`s07b`) | 9 (`s07d`) | 21 |

- [F] Cell difference per block: +4, 0, −1.
- [F] Model errors (Ollama HTTP 500, "token repeat limit reached"): T09/1003 and T10/1003 in `s07a`, none in `s07b`, `s07c` or `s07d`. They count as not resolved, as in ADR-0004's counts of 30.
- [F] `finish_reason` is `stop` for every recorded call; no answer reached `max_tokens`.

## Per-task outcomes, seeds 1000 to 1008 (1 resolved, 0 not, M model error)

| Task | C1 S1 | C0 S0 |
|---|---|---|
| T02 | 110111101 (7/9) | 001111110 (6/9) |
| T03 | 9/9 | 9/9 |
| T04 | 110000010 (3/9) | 000000011 (2/9) |
| T10 | 111M00110 (5/9) | 110000101 (4/9) |
| T01, T05–T09 | 0/9 | 0/9 |

- [F] T04 is resolved in C0 S0 for the first time (seeds 1007 and 1008). At seeds 1000–1002 it was resolved only in the S1 cells.
- [F] In C1 S1 at seeds 1003–1005, T04 and T10 resolve nothing.

## Noise (ADR-0005 Decisions 3 and 4)

| Quantity | C1 S1 | C0 S0 |
|---|---|---|
| Σ p_t (1 − p_t) | 0.642 | 0.642 |
| Var of a count of 30 (k = 3) | 1.93 | 1.93 |
| SD, binomial model | 1.39 | 1.39 |
| SD of the three block counts | 2.00 | 1.73 |

- [F] Unpaired difference of two cells: SD 1.96, 2·SD = 3.93, **T = 4**.
- [F] Paired V2 − V0 difference (V0 side taken as 0, Decision 2): 2·SD = 2.78, **T = 3**.
- [F] The precomputed estimate of ADR-0005 (T ≈ 4) is confirmed. The variance is larger than the estimate (1.93 against 1.33), but 2·SD stays just under 4.
- [I] The block SDs (2.00, 1.73) are above the binomial model (1.39), as expected when 9 seeds underestimate tasks seen at 0/9. T is a lower bound (ADR-0005 Consequences).
- [I] `s05c` (v6) fits the v7 blocks of its cell: 6 against 6 and 9. ADR-0005 did not define "fits" more precisely; no rerun is made.

## Rereading ADR-0004 (Decision 5)

| # | ADR-0004 verdict | Rule applied | With T |
|---|---|---|---|
| P1 | Supported, +7 | unpaired, T = 4 (C0 S0 V0 not measured: larger variance used) | Supported (+7 ≥ 4, 3 tasks) |
| P2 | Inconclusive, +6 / +2 / +3 | paired, T = 3 = ADR-0004's own threshold | Unchanged |
| P3 | Supported, mean +3.5 | see below | **Open question** |
| P4 | Inconclusive, mean +0.5 | — | Unchanged |

**P3.** ADR-0005 Decision 5 wrote, before the data, that P3 falls to inconclusive with T ≈ 4. But T is defined for **one** difference between two cells (Decision 4), and P3 is the **mean** of two such differences over four cells.
- [F] With every cell at the measured variance, the mean has SD sqrt(4 · 1.93) / 2 = 1.39, so 2·SD = 2.78 and its threshold would be 3. Under that reading P3 (+3.5) stays supported.
- [F] Applied as written, T = 4 makes it inconclusive.
- [I] The two readings disagree, and ADR-0005 does not settle it. This is left to the user (inventory question proposed, not applied).
- [F] Independently of the threshold: P3 rests on T04 and T10 (ADR-0004 amendment). At seeds 1003–1008, T04 is resolved 1 time in C1 S1 and 2 times in C0 S0; T10 2 and 2 times.
- [I] The S effect seen at seeds 1000–1002 does not recur at the new seeds in these two cells. This is not a measure of S, which needs S0 and S1 at the same C; it is a warning.

## Consequences

- [I] The smallest supported difference for the next study at k = 3 is max(3, T) = 4 for unpaired cells, 3 for paired V differences.
- [I] T = 4 is under 7, so k = 3 can still read the largest effect seen (Decision 5), but only that one. A per-cell difference of 4 is the same size as the spread between blocks of one cell (C1 S1: 10, 6, 8).
- [H] More tasks would raise the power more than more seeds: the noise comes from three tasks (T02, T04, T10), and seven tasks never move.
