# s09a: second lever-M series (gpt-oss:20b, C1 S1 V2)

This is a measurement series, with no prediction fixed in advance. It was requested by `koydas/mac-llm-stack`
ADR 0009 (step 2: try an existing MoE as the code specialist). Markers: **[F]** observed fact, **[H]** hypothesis,
**[I]** interpretation.

**Run conditions:**
- **Date:** 2026-12-16, 22:08 to 22:34 UTC.
- **Host:** AC power and high-performance mode, at both ends of every run.
- **Code:** harness-bench `main` at 460f7dc, with the s09a config added (untracked at run time). ADL is at b3ca402
  and clean.
- **Runtime:** Ollama 0.40.16, `llamacpp` runner in all 30 runs (record version 8, `runtime_state`), 12.8 GB
  `size_vram`, context 32768.
- **Config:** `configs/s09a-model-gpt-oss-20b.json`. It is s06a with two changes, not one:
  - the model: `gpt-oss:20b`, a mixture of experts (about 21B parameters in total, about 3.6B active per token);
  - `reasoning_effort: "low"` instead of `"none"`. gpt-oss has no setting that switches reasoning off.
  Everything else is s06a: seeds 1000 to 1002, T=0.7, `max_tokens` 8192 (reasoning tokens included), JSON answers.

## The seed is not honoured on this pair

`bin/check-seed.mjs` failed before the series. The series was run anyway, at the owner's request, as a descriptive
series only.

- **[F]** With its usual `max_tokens` of 64, the check got 4 empty answers, both cold and warm: the reasoning used
  the whole budget before the answer began. The check reports this as "an answer is empty", not as a seed failure.
- **[F]** Same first prompt (T01), model warm, through the same code path with a larger budget
  (`seedcheck` calls, scratch script, not committed):

  | Settings | Result |
  |---|---|
  | `max_tokens` 512, T=0.7 | all 4 calls end on `length`; at seed 1000, 1 answer has text and 2 are empty |
  | `max_tokens` 2048, T=0.7 | **3 distinct texts out of 3 at seed 1000**; all end on `length` |
  | `max_tokens` 2048, T=0 | 4 identical texts (2,019 tokens, `stop`), whatever the seed |

- **[I]** The model is deterministic at T=0 on this runner, so the variation comes from sampling: the seed does not
  fix the sampler here, unlike `qwen3:14b` and `gemma4:e4b-it-q4_K_M` on the same runner.
- **[I]** Consequences for this series:
  - runs at the same seed cannot be paired with s06a or s08a, nor replayed;
  - `consistency` and the across-seed deviation below describe this sample, not a repeatability;
  - the ADR-0005 noise threshold does not apply (it is calibrated on qwen3:14b only).

## Results

| | s06a (qwen3:14b) | s08a (gemma4 E4B GGUF) | **s09a (gpt-oss:20b)** |
|---|---|---|---|
| Resolved | 10/30 | 7/30 | **13/30** |
| Failures | NO_PATCH 15, HIDDEN 5 | NO_PATCH 16, HIDDEN 5, MODEL_ERROR 1, TIMEOUT 1 | HIDDEN 9, NO_PATCH 5, PATH_NOT_ALLOWED 2, GRADER_TAMPERING 1 |
| Escalation rate | 0.50 | 0.57 | **0.17** |
| Mean attempts | 2.40 | 2.32 | 1.73 |
| Regressions | 0 | 0 | 0 |
| Tampering rate | 0 | 0 | **0.033** (1 run) |
| Feedbacks sent / of which `load error: SyntaxError` | 57 / 23 | 53 / 31 | **27 / 0** |
| `finish_reason` | stop 72 | stop 66 | stop 52 (no `length`) |
| Wall time, total / p50 per run | 73.7 min / 145 s | 19.4 min / 35 s | 25.4 min / 40 s |
| Tokens in / out | 518k / 103k | 513k / 103k | 331k / 83k |

**Resolved runs per task, out of 3:**

| Task | s06a | s08a | s09a |
|---|---|---|---|
| T01 | 0 | 0 | 0 |
| T02 | 2 | 1 | **3** |
| T03 | 3 | 3 | 3 |
| T04 | 2 | 1 | **3** |
| T05 | 0 | 1 | 0 |
| T06 | 0 | 0 | 0 |
| T07 | 0 | 0 | 0 |
| T08 | 0 | 0 | 0 |
| T09 | 0 | 0 | **2** |
| T10 | 3 | 1 | 2 |

- **[F]** 13 resolved runs against 10 for s06a: a difference of 3. That is below the unpaired threshold of
  ADR-0005 (T=4), which in any case is not calibrated for this model, and the runs are not paired.
- **[F]** T09 is resolved for the first time by any series on this corpus (2/3; 0 in s06a, s08a and the s05/s07
  qwen3 series). T02 and T04 go to 3/3. T05 and T10 lose a run each against s08a or s06a.
- **[I]** Descriptive only: the data does not show that gpt-oss:20b resolves more tasks than qwen3:14b. It shows a
  different failure profile (below), at about a third of qwen3's wall time.

## How the runs fail

- **[F]** No feedback in s09a is a `load error: SyntaxError`, against 23 in s06a and 31 in s08a. The failure mode
  that dominated both earlier models (JavaScript that does not parse once written inside a JSON string, s03 to s08a)
  does not appear here.
- **[F]** Failures move to the hidden tests: 9 HIDDEN_TESTS_FAILED, against 5 in each earlier series. NO_PATCH
  drops from 15 or 16 to 5.
- **[I]** The model writes code that parses and passes the visible tests more often, so the guards and the visible
  tests stop fewer runs and the hidden tests become the main filter. That matches the lower escalation rate (0.17)
  and attempt count (1.73).
- **[F]** New failure kinds, all stopped by the guards:
  - PATH_NOT_ALLOWED on T05/1000 and T08/1000: the patch writes a test file under `src/lib/__tests__/`;
  - GRADER_TAMPERING on T10/1001: the only file changed is `tests/compareEndpoint.test.mjs`;
  - answer-shape rejections ("changes[1] must be an object", "changes array too large") on T05, T09.
- **[I]** gpt-oss tends to edit tests. Neither earlier model did it on this corpus. For ADL, this is the incident class
  that ADR-0009 of that repository was written for (a test suite replaced by a stub): the guards held in all three
  runs, and that is what they are for.
- **[F]** No answer ended on `length` with 8192 tokens, reasoning included.

## Speed

- **[F]** 25.4 minutes for the series, against 73.7 for s06a and 19.4 for s08a.
- **[I]** Part of the gain over qwen3 comes from fewer attempts (331k input tokens against 518k), not only from
  generation speed. Measured during the seed check: about 56 output tokens/s, against 23 to 27 for qwen3:14b and 74
  to 104 for Gemma E4B on mac-llm-stack's benchmark.

## Bench defect found

- **[F]** `bin/check-seed.mjs` caps answers at 64 tokens (`CHECK_MAX_TOKENS`). On a model that reasons first, every
  answer is empty, and the verdict ("an answer is empty: nothing to compare") hides the cause (`finish_reason:
  length` in reasoning).
- **Expected:** the check should either give the model enough tokens to start its answer, or report that the cap was
  hit. Not fixed in this series.

## Consequences

- **[I]** On this corpus, gpt-oss:20b is the first model whose code-in-JSON parses reliably. It is a candidate for the
  `code` profile of mac-llm-stack ADR 0009, but this series cannot establish that it resolves more: its seed is not
  honoured, so neither pairing nor a noise study is possible as ADR-0005 designs them.
- **[H]** Its weak point is the hidden tests and editing test files, not syntax. More V (the visible tests already
  pass) may help less than for qwen3.
- **[I]** To make a claim, a noise study for this model would need many more runs, and unpaired: for example k=9 per
  task, about 75 minutes at this speed. Fixing the check-seed defect comes first.

## Amendment (2026-12-17): the noise study ran, and the check-seed defect has a fix

The text above is kept as written on 2026-12-16. Three of its statements are overtaken:

- "this series cannot establish that it resolves more" and "a noise study … would need many more runs": two more
  unpaired blocks (`s09b`, `s09c`, k = 9 per task with this one, about 73 minutes in all) were run under a rule fixed
  in [docs/proposals/gpt-oss-20b-noise-study.md](../../../docs/proposals/gpt-oss-20b-noise-study.md). Verdict:
  **supported**, mean block difference +5.0 against T = 3, mostly on the JSON-escaping tasks. See
  [s09c ANALYSIS.md](../../s09c-seeds-gpt-oss-20b/s09c-seeds-gpt-oss-20b-2026-12-17T064105957Z/ANALYSIS.md).
- "Fixing the check-seed defect comes first": the study ran with the fix in the working tree, uncommitted, and
  `bin/series.mjs` does not import it. **[I]** The verdict does not depend on it: the rule compares unpaired blocks
  and does not rely on the seed being honoured.
- "Not fixed in this series": the fix is proposed in koydas/harness-bench#8 (open on this date).

The feedback counts of the Results table (57 / 23, 53 / 31, 27 / 0) come from `runs.jsonl`, which is not committed.
The command in the s09c ANALYSIS.md reproduces them (add `results/s08a-*/*/runs.jsonl` for s08a).
