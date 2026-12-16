# s08a: first lever-M series (gemma4:e4b-it-q4_K_M, C1 S1 V2)

This is a measurement series, with no prediction fixed in advance. Markers: **[F]** observed fact, **[H]**
hypothesis, **[I]** interpretation.

**Run conditions:**
- **Date:** 2026-12-16, 19:59 to 20:18 UTC.
- **Host:** AC power and high-performance mode, at both ends of every run.
- **Code:** HEAD fb4ae93 (branch `codex/compare-resume`), with no tracked changes. ADL is at b3ca402 and clean.
- **Runtime:** Ollama 0.40.16, `llamacpp` runner, read from `/api/ps` before and after the series. The run records
  do not store the runner yet (proposal `docs/proposals/gemma4-e4b-as-lever-m.md`, point 2).
- **Config:** `configs/s08a-model-gemma4-e4b-gguf.json`. It is s06a with only `model.model` changed: same levers,
  seeds 1000 to 1002, T=0.7, `max_tokens` 8192, JSON answers, record version 7.
- **Why this tag:** the bare `gemma4:e4b` tag is served as MLX and ignores the seed. This GGUF tag honours it:
  1 distinct text out of 3 at T=0.7 and at T=0, checked the same day.

## Results

| | s06a (qwen3:14b) | s08a (gemma4 E4B GGUF) |
|---|---|---|
| Resolved | 10/30 | 7/30 (7/28 scored) |
| Resolution rate (errors excluded) | 0.333 | 0.250 |
| Failures | NO_PATCH 15, HIDDEN 5 | NO_PATCH 16, HIDDEN 5, MODEL_ERROR 1, ERROR (TIMEOUT) 1 |
| Escalation rate | 0.50 | 0.57 |
| Mean attempts | 2.40 | 2.32 |
| Consistency over k | 0.8 | 0.6 |
| Stddev across seeds | 0.115 | 0.153 |
| `finish_reason` | stop 72 | stop 66 |
| Wall time, total / p50 per run | 73 min / 145 s | **19 min / 35 s** |
| Tokens in / out | 518k / 103k | 513k / 103k |

**Resolved runs per task, out of 3:**

| Task | s06a | s08a |
|---|---|---|
| T01 | 0 | 0 |
| T02 | 2 | 1 |
| T03 | 3 | 3 |
| T04 | 2 | 1 |
| T05 | 0 | **1** |
| T06 | 0 | 0 |
| T07 | 0 | 0 |
| T08 | 0 | 0 |
| T09 | 0 | 0 |
| T10 | 3 | 1 |

- **[F]** Gemma solves only one task qwen3 never solves in s06a: T05, at seed 1002, on the third attempt.
  It loses one run on T02 and T04 and two runs on T10. Both models fail T01 and T06 to T09.
- **[F]** The difference is 3 runs (10 vs 7).
- **[I]** That difference is below the unpaired threshold of ADR-0005 (T=4), and in any case this comparison sits
  outside the ADR-0005 calibration, which is qwen3:14b only.
- **[I]** Runs at the same seed are not paired across models, since a seed does not give the same text on two
  models.
- **[I]** This is descriptive only: the data does not show that Gemma resolves fewer tasks, only that it does
  not resolve more.

## How the runs fail

- **[F]** Of all the feedback sent back to the model, 31 out of 53 are a `load error: SyntaxError` from the visible
  tests. In s06a it was 23 out of 57. Guard rejections drop from 19 to 11.
- **[I]** Gemma's main weakness here is the JavaScript it writes inside the JSON string: the file does not parse.
  It is not the scope of its changes, which the guards check.
- **[F]** On T09, every s08a run is NO_PATCH after 3 attempts, with `parsePrRef` errors in the visible tests.
  In s06a, T09 was NO_PATCH as well.
- **[F]** MODEL_ERROR on T01/1000: Ollama returned HTTP 500, "prediction aborted, token repeat limit reached",
  after 16 s. The same server-side abort appeared once with qwen3 (s06b, T09/1001).
- **[F]** ERROR TIMEOUT on T07/1002: the grader timed out on the patch of `.devops/runtime-version.js`, after one
  call ending in `stop` (1,009 output tokens).
- **[H]** The patch makes the tests hang. This was not investigated further.

## Speed

- **[F]** The series took 19 minutes, against 73 for s06a, for the same input and output token volume (about
  513k in and 103k out).
- **[I]** That makes Gemma about 3.8 times faster per series on this host. A k=6 or k=9 Gemma series would cost
  about as much time as one k=3 qwen3 series.

## Consequences

- **[I]** At C1 S1 V2, Gemma 4 E4B is not a better patch generator than qwen3:14b on this corpus. It is a much
  faster one, with a resolution rate that is lower but within noise.
- **[H]** Its weak point (syntax errors in long JS files written as JSON strings) might respond to
  `answer_format` blocks (ADR-0003, s04c) better than qwen3 did. That would be the next lever-M cell to run.
- **[I]** Before comparing more cells on Gemma, the runner should be recorded in each run (proposal, point 2), and
  a block of seeds should measure seed noise for this model, as ADR-0005 did for qwen3.
