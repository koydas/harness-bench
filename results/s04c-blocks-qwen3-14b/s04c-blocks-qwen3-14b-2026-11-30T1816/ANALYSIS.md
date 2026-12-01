# s04 — analysis of the three ADR-0003 arms (C1 S1 V2, qwen3:14b on Ollama)

Covers `s04a` (json + `json_object`), `s04b` (json, no `response_format`) and `s04c` (blocks, no `response_format`). **[F]** observed, **[H]** hypothesis, **[I]** interpretation.

## Verdict against the prediction fixed before the run

| First answers broken (`bin/first-answers.mjs`) | s03 | s04a (A) | s04b (B) | s04c (C) |
|---|---|---|---|---|
| T04, T08, T09, T10 (of 12) | 11 | 11 | 12 | **12** |
| All tasks (of 30) | 14 | 14 | 16 | 18 |
| of which unreadable answers (of 30) | 0 | 0 | 7 | 16 |

- **[F]** ADR-0003, Decision 6: "if C stays at 8 or more, the transport hypothesis is rejected". C is at 12. **By the rule, it is rejected**, and the `blocks` format as built is not an improvement. B is at 12, so removing constrained decoding alone is not the remedy either.
- **[F]** A caveat on the measure: Decision 5 defines it as a file `node --check` rejects, or a change without a path. The script, written before the run, also counts an unreadable answer as broken. The text does not say so. Read literally, an unreadable answer yields no file to check: C would score 2 of 12 (T08 seeds 1001 and 1002) by not counting the other 10. That reading would reward an unusable format, so it is not used.

## Why C is broken: the envelope, not the code

- **[F]** 10 of the 12 are answers the strict reader refuses: 8 have an unclosed `FILE` block and 2 wrap the file in a Markdown fence. The other 2 (T08 seeds 1001 and 1002) end each file with a lone fence line, which the fence check does not see, and `node --check` rejects it.
- **[F]** Over all 30 runs: 16 unreadable first answers (10 unclosed, 6 fenced); 28 unreadable answers of 74 in total.
- **[F]** 15 of 30 first answers contain a fence line the task did not call for, although the prompt forbids fences around a file. T09 seed 1000 closes with "``` FILE>>>" on one line; T09 seeds 1001 and 1002 and T10 ×3 stop right after the closing fence.
- **[H]** The unclosed answers of T04 seed 1000, T09 and T10 are complete files whose last delimiter was dropped or merged with a closing fence, not truncations. Those of T01 (seeds 1000, 1001) and T08 seed 1000 stop without a fence. The record holds no `finish_reason`, so truncation is not formally excluded.
- **[F]** Feedback does not fix it: T09 ×3 and T10 seeds 1000 and 1002 get "the FILE block … is not closed" three times. The message does not mention the fence the model wrote.

## Exploratory, after the fact (not a test of the prediction)

Envelope removed by an ad hoc script (fences and missing closing delimiter dropped), then `node --check` on the code:

- **[F]** 3 of the 12 (3 of 30 overall) are syntactically broken: T08 seed 1000 (a stray Chinese token in an unfinished expression), T09 seed 1002 and T10 seed 1000 (a missing closing quote). None at a backslash.
- **[F]** In T04, T09 and T10, all 30 lines of the 9 first answers that hold a backslash are verbatim lines of the fixture. In `s04a` (first answers identical to s03) 8 of those 9 answers have a syntax error at a backslash, and T09 seed 1001 is damaged without one.
- **[I]** The backslash damage seen in JSON does not occur in this sample outside JSON strings. Two things were bundled in "transport": escaping (which the blocks remove here) and the envelope (which the model does not keep). The prediction, which needed both, fails.
- **[H]** A format that uses the fence the model writes by itself would keep the first gain. It must be a new arm with its own prediction, and these tasks have now suggested it twice: confirmation needs other tasks.

## Controls

- **[F]** First answers of `s04a` are byte-identical to s03 in 30 of 30 runs. `s04a` against `s04b`: 21 of 30.
- **[F]** Every run of the three arms records high-performance and AC power at start and end. The battery still fell while on AC (100 % to 70 % with a partial recharge); a brief unplug inside a run is not excluded.
- **[F]** B: 6 of its 7 unreadable first answers fail on a bad escape (T09 ×3, T10 ×3), the other on a control character (T02 seed 1001).
- **[F]** `s04b` was followed by a pause. `s04c` started at 13:16 with no model loaded in Ollama, unlike `s04b`, which followed `s04a` directly.

## Secondary measures

| | s03 (v3 feedback) | s04a | s04b | s04c |
|---|---|---|---|---|
| Resolved (of 30) | 12 | 10 | 7 | 9 |
| Escalated | 12 | 15 | 18 | 14 |
| Accepted but wrong | 6 of 18 | 5 of 15 | 5 of 12 | 7 of 16 |
| Guard rejections | 19 | 19 | 13 | 14 |
| Test rejections | 29 | 38 | 35 | 16 |
| Unreadable answers | 0 | 0 | 16 | 28 |
| Retries repeated verbatim | 9 of 36 | 11 of 42 | 15 of 46 | 9 of 44 |
| Tokens in / out (thousands) | — | 518 / 103 | 570 / 113 | 539 / 104 |
| Wall time (min) | 71.5 | 74.0 | 82.1 | 74.9 |

- **[F]** A to B: T10 ×3 lost. B to C: T04 seed 1002 and T10 seed 1001 gained. A to C: T04 seed 1002 gained, T10 seeds 1000 and 1002 lost. No regression, no tampering.
- **[I]** With 30 runs per arm, 7, 9 and 10 resolved do not separate the arms. Resolution is confounded by the attempts spent on envelopes.
- **[F]** s03 to s04a: T02 seed 1002 and T04 seed 1002 lost, with identical first answers. **[H]** From the v4 feedback.
- **[F]** Chinese characters appear in the first answers of T08 ×3 in all three arms (over all tasks and attempts: 7, 5 and 10 answers in A, B, C). They are not a format effect.

## Not verified

- **[H]** A blocks answer that stops after a fence was not cut by `max_tokens` (no `finish_reason` recorded).
- **[H]** The repositories are public and recent; a model may recall a fix.

## Proposed next steps (not done)

1. Record `finish_reason` (record version 6), so a truncation is distinguishable from a missing delimiter.
2. Amend ADR-0003 with this result, then decide: an arm D (`fenced`, the model's own envelope) with a prediction fixed in advance and tasks that did not suggest it, or keep `json` + `json_object` and go on to C/S/V.
3. Make the unreadable-answer rule of the primary measure explicit in ADR-0003.
