# s09b + s09c: gpt-oss:20b noise study against qwen3:14b (C1 S1 V2)

This analysis applies [docs/proposals/gpt-oss-20b-noise-study.md](../../../docs/proposals/gpt-oss-20b-noise-study.md),
written on 2026-12-17 at 05:55 UTC, before either block ran. That date is the document's own: the proposal was first
committed together with these results (e1d9634), so git does not show that it came first (see its Status). Markers: **[F]** observed fact, **[H]** hypothesis,
**[I]** interpretation.

**Run conditions:**
- **Date:** 2026-12-17. `s09b` from 06:14 to 06:41 UTC, `s09c` from 06:41 to 07:02 UTC, one after the other,
  started by a script that waited for stable AC power. `caffeinate -i` kept the Mac awake during the series.
- **Host:** AC power and high-performance mode at both ends of all 60 runs. The battery stayed between 14 % and 17 %
  while charging: under this load the adapter barely keeps up.
- **Code:** harness-bench 460f7dc, plus the uncommitted check-seed fix (`src/seed_check.mjs`, `bin/check-seed.mjs`,
  which `bin/series.mjs` does not import) and the two configs. ADL is at b3ca402 and clean.
- **Runtime:** Ollama 0.40.16, `llamacpp` runner in every run (record version 8).
- **Configs:** `s09b-seeds-gpt-oss-20b` (seeds 1003-1005) and `s09c-seeds-gpt-oss-20b` (1006-1008). They are `s09a`
  except for the series name, the description and the seed.

## A first s09b attempt that does not count

- **[F]** A first `s09b` started at 05:56 UTC. At 06:10 the Mac switched to battery (15 %) and to low-power mode, and
  the series stopped after 24 runs, as the host pin requires. Its directory
  (`s09b-seeds-gpt-oss-20b-2026-12-17T055607015Z`, `plan.json` and `runs.jsonl` only) is kept as a record.
- **[F]** It cannot be resumed: its 24th run (T08/1005) ended on battery, and `restore` rejects a run whose host does
  not match the pin. No record was edited. `s09b` was rerun from the start once AC power was back.
- **[F]** `s09c` was refused at 06:10 at the start, for the same reason, and produced no run.
- **[I]** The analysis uses the rerun only. The partial outcomes were not read before the rule was applied.

## Result, by the rule fixed before the data

| Model | Block 1000-1002 | Block 1003-1005 | Block 1006-1008 | Total / 90 | Var (k = 3) |
|---|---|---|---|---|---|
| qwen3:14b (s06a, s07a, s07c) | 10 | 6 | 8 | 24 | 1.93 |
| gpt-oss:20b (s09a, s09b, s09c) | 13 | 12 | 14 | 39 | 1.70 |

Errors are counted as unresolved: every block count is out of 30 runs. The generated scorecards use another
denominator: their `resolution_rate` is over scored runs only, errors excluded (`docs/metrics.md`). So `s09b` shows
41.4 % (12 of 29 scored, 1 error) and `s09c` 53.8 % (14 of 26 scored, 4 errors), not 12/30 and 14/30. The qwen3 blocks
are counted the same way: `s07a`'s 6/30 includes its 2 errors (21.4 %, 6 of 28, in its scorecard). The choice is
conservative for gpt-oss, which has 5 errors against 2 for qwen3. Over scored runs only, the blocks would be
13/30, 12/29, 14/26 against 10/30, 6/28, 8/30.

- **[F]** Block differences, gpt-oss minus qwen3: +3, +6, +6. **Mean: +5.0.**
- **[F]** `T = ceil(2 · sqrt(3 · (1.93 + 1.70)) / 3) = ceil(2.20) = 3`. Smallest supported difference: `max(3, T) = 3`.
- **[F]** **Verdict: supported.** By the rule fixed beforehand, gpt-oss:20b resolves more runs than qwen3:14b in this
  cell, as each model is served (gpt-oss with `reasoning_effort: low`, qwen3 with `none`).
- **[F]** gpt-oss's three blocks (13, 12, 14) spread less than qwen3's (10, 6, 8). Nothing suggests a drift over the
  night.

**Resolved runs per task, out of 9:**

| Task | qwen3:14b | gpt-oss:20b |
|---|---|---|
| T01 | 0 | 0 |
| T02 | 7 | **9** |
| T03 | 9 | 9 |
| T04 † | 3 | **9** |
| T05 | 0 | 1 |
| T06 | 0 | 0 |
| T07 | 0 | 0 |
| T08 † | 0 | 0 |
| T09 † | 0 | **6** |
| T10 † | 5 | 5 |

† The four JSON-escaping tasks of the experimental report.

## Where the gain comes from (reported, does not change the verdict)

- **[F]** On the four JSON-escaping tasks: 20 of 36 for gpt-oss, against 8 of 36 for qwen3. On the six other tasks:
  19 of 54 against 16 of 54, which is a mean block difference of +1.0.
- **[F]** `load error: SyntaxError` feedbacks over the 90 runs: 1 for gpt-oss, 81 for qwen3. Per block:

  | Model | Block 1000-1002 | Block 1003-1005 | Block 1006-1008 | Total |
  |---|---|---|---|---|
  | qwen3:14b (s06a, s07a, s07c): feedbacks / of which SyntaxError | 57 / 23 | 58 / 31 | 61 / 27 | 176 / 81 |
  | gpt-oss:20b (s09a, s09b, s09c): feedbacks / of which SyntaxError | 27 / 0 | 34 / 1 | 16 / 0 | 77 / 1 |

  These counts come from `runs.jsonl`, which is not committed (`.gitignore`): no summary or scorecard holds them. A
  feedback counts once if its `detail` contains `load error: SyntaxError`. With the raw files, from the repository
  root (the `s09b` glob selects the rerun, not the first attempt):

  ```sh
  node -e 'for (const f of process.argv.slice(1)) {
    const fb = require("fs").readFileSync(f, "utf8").trim().split("\n").flatMap((l) => JSON.parse(l).feedback);
    console.log(f.split("/")[1], fb.length, fb.filter((x) => x.detail.includes("load error: SyntaxError")).length);
  }' results/s06a-*/*/runs.jsonl results/s07a-*/*/runs.jsonl results/s07c-*/*/runs.jsonl \
     results/s09a-*/*/runs.jsonl results/s09b-*/*T061441545Z/runs.jsonl results/s09c-*/*/runs.jsonl
  ```

  It prints one line per series: name, feedbacks sent, feedbacks with a SyntaxError.
- **[I]** Most of the gain is the one the bench has measured since s03: getting code through a JSON string intact.
  gpt-oss does it, and qwen3 does not. That gain is real for any pipeline that asks for code inside JSON (ADL,
  this bench), but it says little about reasoning on the other tasks, where the difference stays small.
- **[H]** The proposal fixed no rule for the six other tasks. Their +1.0 is below any threshold derived from these
  variances, but that reading was not fixed in advance.

## Failure kinds over the 90 gpt-oss runs

- **[F]** HIDDEN_TESTS_FAILED 25, NO_PATCH 13, MODEL_ERROR 5, PATH_NOT_ALLOWED 4, BLOCKED 3, GRADER_TAMPERING 1.
  There are no regressions.
- **[F]** All 5 MODEL_ERROR are Ollama aborting the generation: HTTP 500, "prediction aborted, token repeat limit
  reached" (T09/1003, T05/1008, T06/1007, T06/1008, T10/1006). 4 of the 5 are in `s09c`. qwen3 had 2 MODEL_ERROR in
  its 90 runs, and they are the same abort (T09/1003 and T10/1003 in `s07a`, see its ANALYSIS.md): the failure is
  more frequent on gpt-oss, not new. The task and seed of each error come from `runs.jsonl` (`model_error`).
- **[F]** The 3 BLOCKED are on T06: the model declines to import `mongoose`, which `package.json` does not declare. That
  is a legitimate escalation.
- **[F]** In 5 runs the patch writes a test file or a file outside the task (4 PATH_NOT_ALLOWED, 1 GRADER_TAMPERING),
  and the guards stopped all 5. qwen3 had none of these in its 90 runs.
- **[I]** gpt-oss trades syntax failures for two risks: repetition loops, more frequent than on qwen3 (5 against 2),
  and edits outside the task, test files included, which are new. The second one is the reason ADL has guards (ADL ADR-0009).

## Cost

- **[F]** Wall time per block: 25.4, 26.4 and 21.4 min for gpt-oss, against about 74 min for qwen3 (s06a).
- **[F]** Tokens over three blocks: about 968k in and 231k out for gpt-oss.

## Consequences

- **[I]** For mac-llm-stack ADR 0009, gpt-oss:20b becomes the measured candidate for the `code` profile, with three
  caveats that go with it:
  - the gain sits mostly in code-in-JSON;
  - the seed is not honoured, so a single run cannot be replayed exactly;
  - the guards must stay on, because of the edits outside the task.
  Adopting it in a pipeline (ADL's local provider, task-coordinator) is the owner's decision.
- **[I]** The `token repeat limit` aborts (5 of 90, against 2 of 90 for qwen3) are a failure mode worth watching. Ollama's repeat settings or
  a retry on that specific error are options, not measured here.
- **[H]** On the six non-escaping tasks the models are close. New tasks would tell more than new seeds
  (ADR-0005 amendment).
