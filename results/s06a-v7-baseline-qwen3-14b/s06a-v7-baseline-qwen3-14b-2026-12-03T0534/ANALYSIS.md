# s06a–d: v7 baseline and repeatability (qwen3:14b, C1 S1)

Measurement series, no prediction fixed. Markers: [F] observed fact, [H] hypothesis, [I] interpretation.

Runs: 2026-12-03, 00:34–04:20 local, AC power, high-performance, each series gated at ≥ 35 % battery.
Code: HEAD 4f2436c plus the uncommitted record_version 7 tree; the tracked diff at analysis time is byte-identical to the diff saved at launch.

## Results

| Series | V | Resolved | Failures | finish_reason | Model errors |
|---|---|---|---|---|---|
| s06a | 2 | 10/30 | NO_PATCH 15, HIDDEN 5 | stop 72 | 0 |
| s06b | 0 | 3/30 | EXISTING 21, HIDDEN 4, MODEL_ERROR 1, NO_PATCH 1 | stop 28, length 1 | T09/1001 |
| s06c | 0 | 3/30 | identical to s06b | stop 28, length 1 | T09/1001 |
| s06d | 2 | 10/30 | identical to s06a | stop 72 | 0 |

- [F] Resolved runs per task are the same in s06a, s06d and s04a (T02 2, T03 3, T04 2, T10 3), and the same in s06b, s06c and s05d (T03 3).
- [F] Outcome agreement, run by run: s06a/s06d 30/30, s06b/s06c 30/30, s06a/s04a 30/30, s06b/s05d 30/30.

## First-answer identity

| Pair | Identical first answers |
|---|---|
| s06a / s04a | 30/30 |
| s06a / s06d | 28/30 |
| s06b / s06c | 27/30 |
| s06b / s05d | 25/30 |

- [F] Every s06 difference falls on the same two runs, T06/1000 and T08/1000; b/c adds T09/1001 (model error, no answer on either side). s06b/s05d adds T08/1002 and T09/1002, which v6 recorded differently (see below).
- [F] The differing answers are of near-equal length (3127–3180 and 13344–13383 characters) and give the same outcome.
- [I] The drift earlier attributed to "the preceding calls" is better described as two unstable (task, seed) pairs: identical call sequences (s06b then s06c) still diverge on them, while s06a reproduces s04a exactly after a different history.
- [H] Non-deterministic numerics on long generations in Ollama; not tested.

## What the v7 fixes changed

- [F] T09/1002 at V0: v6 (s05d) recorded `fetch failed` as a model error; v7 records `finish_reason: length` at 8192 output tokens after ~353 s, failure NO_PATCH, in both s06b and s06c.
- [F] T09/1001 at V0 remains a model error in v7: Ollama HTTP 500, "token repeat limit reached". This is a server-side abort, not a bench defect.
- [F] At C1 S1 V2, no outcome changed between v6 (s04a) and v7 (s06a); T08 and T09 stay at 0/3 with NO_PATCH and `finish_reason: stop`.
- [I] The path-leak fix had no visible effect on this cell; its effect was on T05 in s05b only.

## Consequences

- [I] At this setup, a single series per cell is repeatable at the outcome level: noise between identical series is 0 of 30 runs here. Differences of a few runs between cells in s05 are therefore not explained by run-to-run noise of this kind.
- [I] This holds for one model, one host and temperature 0.7 with fixed seeds; it says nothing about variance across seeds.
- [H] A noise ADR could fix its threshold from this: 0/30 observed, with two known unstable pairs.
