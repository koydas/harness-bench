# s02 — analysis (C1 S1 V2, qwen3:14b on Ollama, feedback contract v2)

Companion to [`SCORECARD.md`](SCORECARD.md). **[F]** observed, **[H]** hypothesis, **[I]** interpretation.

s02 is s01 with the three bench fixes of the ADR-0002 amendment (2026-11-27): failing-test summary instead of the TAP tail, output shape restated in every feedback turn, host pinned (high-performance, AC power, held for the whole series). Same tasks (dataset `cec2c64546c8`), seeds, temperature, model and ADL SHA.

## Headline

- **[F]** 10 of 30 runs resolved (33.3 %), against 12 of 30 for s01. Escalation 43.3 % (s01: 36.7 %). No regression, no tampering, no error.
- **[F]** The **first answer is byte-identical to s01 in 30 of 30 runs** (same seed, same prompt). Every difference between the two series therefore comes from the feedback turns, the one thing that changed. The comparison is paired, run by run.
- **[F]** 28 runs have the same outcome in both series. 2 flip, both from PASS to FAIL: T04 seed 1002 and T10 seed 1000. None flips the other way.
- **[I]** On this evidence the v2 feedback contract is **not an improvement**, and maybe a small loss. Two discordant pairs out of 30 is far from significant (a sign test gives p = 0.5); it does not show the contract is worse either.
- **[F]** Wall time 73.4 min (s01: 80.5 min, partly in low-power mode). Throughput on a single power mode: 21–26 output tokens/s. Wall times of s02 are homogeneous; s01's are not.

## The two flips: the summary dropped what the model used

| Run | s01 (TAP tail, PASS) | s02 (summary, FAIL) |
|---|---|---|
| T04 seed 1002 | **[F]** The tail shows the failing source line **and a caret** under the bad token (`'\\'` inside a string the model had emitted). One resend, fixed. | **[F]** The summary gives `SyntaxError: Invalid or unexpected token (src/sync-claude.mjs:21)` and the line, without the caret. The next two answers keep the same syntax error on the same line (the last one adds parentheses). |
| T10 seed 1000 | **[F]** The tail shows the line and the caret at the unterminated regex. One resend, fixed. | **[F]** The summary gives only `Invalid regular expression: missing / (src/gh-get-check-runs.mjs:48)`, no source line. Two identical resends; the third answer fixes the syntax but fails a visible test, and the cap is reached. |

- **[H]** For load-time syntax errors, Node's source excerpt with its caret was the useful part of the raw tail, and `summarizeTapFailures` drops it (it keeps at most the line, and not always). Defect 1 of s01 was real for assertion failures (T09's tail held only stack frames), but the fix over-corrected for syntax errors.
- **[H]** Keeping Node's excerpt (source line + caret) for load errors would recover both runs. Testable on these two runs alone, since the first answer is deterministic.

## The shape restated: no effect on T09

- **[F]** T09 seeds 1000 and 1002 are still rejected by `changes[1] missing non-empty target_path`, as in s01. Restating the shape did not move them.
- **[F]** Seed 1000 sends the same answer three times: `changes[0]` is `src/gh-get-pr.mjs` with 1,104 characters, `changes[1]` has no `target_path` and 6,584 characters of content. Seed 1002's `changes[1]` is `{number: 42, repo: "owner/repo"}`, a sample value, not a change.
- **[H]** Seed 1000's split looks like a quoting error inside `file_content` that the JSON reader recovered into two objects. Then the model does not know it made a second change at all, and no restatement of the shape can tell it. Not verified: it needs the raw answer and ADL's parser side by side.
- **[I]** Defect 2 of s01 is not fixed by the fix. The message names a field; the model would need to see which part of its own answer was read as `changes[1]`.

## The loop does not move a stuck model

- **[F]** 8 of 40 retries in s02 are **verbatim copies of the previous answer** (s01: 8 of 37). They spend a full model call (often two minutes or more) to produce what was just rejected.
- **[I]** A repeated answer is detectable without a model: the loop could stop there (an early escalation, cheaper) or say so in the feedback. Either is a V design change and belongs in an ADR, not in a silent fix.

## Unchanged from s01

- **[F]** T03 3/3 at the first attempt; T02 3/3; T05 0/3 (the hard-coded fallback again); T06 0/3, rejected by the guards that also reject the human fix; T07 0/3, all accepted at the first attempt with the same wrong regexes; T08 0/3; T01 0/3, nine test resends without a fix.
- **[F]** Consistency fell from 100 % to 80 % (T04 and T10 now split 2/3), std-dev across seeds from 0 to 0.058. Both come from the two flips.

## What this says about the thesis

- **[I]** Inside one V level, the wording of the feedback moves the outcome of some runs: V is not only "verification on or off" but also "what the verification says". This is the same finding as s01's (V is worth the coverage of the visible tests), from the other side.
- **[I]** It also makes a comparison of V levels sensitive to a bench detail. A V0 / V1 / V2 series should fix the feedback contract first, then vary the level.

> **Correction (2026-11-30).** The T09 hypothesis above is wrong about the reader. The raw answer is valid JSON and ADL parses it faithfully: the model closes the `file_content` string right after the backslash of `/^#?(\d+)$/` and opens a second object. Seed 1002 splits at the same place. See ADR-0003.

## Proposed next steps (not done)

1. ~~Keep Node's source excerpt and caret for load-time errors in `summarizeTapFailures`; replay T04 seed 1002 and T10 seed 1000 only.~~ **Done 2026-11-28.** **[F]** With the excerpt and caret, both runs give the same first answer and pass at the second attempt, as in s01 ([`replay-caret/`](replay-caret/)). Their records say `record_version: 2`: they ran just before the bump to 3. **[I]** Both runs recover with the excerpt; that does not isolate the caret, since any change of prompt also changes the sampled answer. See the s03 analysis, which also finds that these lines are shown with doubled backslashes.
2. Look at T09 seed 1000's raw answer against ADL's parser to confirm or reject the quoting hypothesis.
3. Decide, in an ADR, what V does with an answer identical to the one it rejected.

## Not verified

- **[H]** As in s01: the repositories are public and recent, a model may recall a fix.
- **[H]** Ollama's prompt-prefix cache may shorten runs that follow a run of the same task.
