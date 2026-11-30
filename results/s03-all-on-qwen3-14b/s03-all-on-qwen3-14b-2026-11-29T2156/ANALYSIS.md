# s03 — analysis (C1 S1 V2, qwen3:14b on Ollama, record version 3)

Companion to [`SCORECARD.md`](SCORECARD.md). **[F]** observed, **[H]** hypothesis, **[I]** interpretation.

s03 is s02 with one change: load-time errors keep Node's source excerpt and caret (ADR-0002, amendment 2026-11-28). Same dataset, seeds, temperature, model, ADL SHA and pinned host.

## Headline

| | s01 (v1: raw TAP tail) | s02 (v2: summary, no caret) | s03 (v3: summary + excerpt) |
|---|---|---|---|
| Resolved | 12/30 | 10/30 | 12/30 |
| Escalated | 11 | 13 | 12 |
| Accepted patches that fail the hidden tests | 7 of 19 | 7 of 17 | 6 of 18 |
| Retries that repeat the previous answer verbatim | 8 of 37 | 8 of 40 | 9 of 36 |
| Wall time | 80.5 min (mixed power modes) | 73.4 min | 71.5 min |

- **[F]** The first answer is identical in all three series, in 30 of 30 runs. The comparison is paired.
- **[F]** s03 resolves exactly the same 12 runs as s01. Against s02, T04 seed 1002 and T10 seed 1000 go from FAIL to PASS; nothing goes the other way. No regression, no tampering, no error.
- **[F]** Both flips are the two replays of 2026-11-28, answer for answer. **[I]** s03 therefore shows that the bench is reproducible; it is not independent evidence for the excerpt.
- **[I]** Over the 30 runs, v3 does no better than the raw tail of v1, and v2 was not shown to be worse than either (two discordant pairs). A net effect of the excerpt is not established: any change of prompt also changes the sampled answer, at temperature 0.7.

## New defect of the bench: the model is shown a line it did not write

- **[F]** Node's TAP reporter doubles backslashes in its `# ` lines. `summarizeTapFailures` undoes this in test names only, not in load errors. A model that wrote `replaceAll('\', '/')` (invalid) is shown `replaceAll('\\', '/')` (**valid**) as the faulty line. Checked by running Node on a one-line file.
- **[F]** Measured on the load-error feedbacks that could be matched to the answer's source: 12 of 15 show a doubled line in s03 (s01: 12 of 15, s02: 14 of 19). They touch the same 9 runs in each series: T01 seed 1000, T02 seeds 1000 and 1002, T04 ×3, T08 ×3. The raw tail of v1 had the defect too.
- **[F]** Of these 9 runs, 5 are resolved in s01 and s03, 4 in s02. The caret can also sit in a different column from the fault it marks, since the line above it is longer than the original.
- **[H]** T08 seeds 1001 and 1002 look stuck on it: the same syntax error on the same line until the cap, seed 1001 with a verbatim repeat. A model told that correct code is wrong has no reason to change it. Not supported by the replay below.
- **[I]** It also weakens the explanation given for the s02 flips. T04's feedback had the doubled line in s02 and s03, so that run recovered in spite of it. The line shown for T10 is not affected.

## Other unresolved tasks

- **[F]** T09 seed 1000: the same answer three times, rejected for `changes[1] missing non-empty target_path`. Seed 1002: the same rejection twice, then a guard on removed exports. Seed 1001: test failures, ending on a verbatim repeat.
- **[F]** T01: two seeds end on a verbatim repeat after `true !== false` assertions. T05, T06, T07: same verdicts as in s01 and s02.

## Replay of the 9 affected runs with TAP escaping undone (record version 4, 2026-11-29)

Raw data: [`replay-unescape/`](replay-unescape/). No feedback shows a doubled backslash any more.

| Run | s01 | s02 | s03 | v4 replay | First answer = s03 |
|---|---|---|---|---|---|
| T01 seed 1000 | fail, 3 attempts | fail, 3 | fail, 3 | fail, 3 | yes |
| T02 seed 1000 | pass, 2 | pass, 3 | pass, 2 | pass, 3 | yes |
| T02 seed 1002 | pass, 3 | pass, 2 | pass, 2 | **fail, 3** | **no** |
| T04 seed 1000 | pass, 2 | pass, 2 | pass, 2 | pass, 3 | yes |
| T04 seed 1001 | pass, 2 | pass, 2 | pass, 2 | pass, 3 | yes |
| T04 seed 1002 | pass, 2 | fail, 3 | pass, 2 | **fail, 3** | yes |
| T08 seed 1000 | fail, 2 | fail, 3 | fail, 2 | fail, 3 | **no** |
| T08 seed 1001 | fail, 3 | fail, 2 | fail, 3 | fail, 3 | yes |
| T08 seed 1002 | fail, 3 | fail, 3 | fail, 3 | fail, 3 | yes |

- **[F]** 3 of 9 resolved, against 5 in s03. On the 7 runs whose first answer is unchanged: one PASS → FAIL (T04 seed 1002), none the other way, and three passes that take one attempt more. One flip is not significant, but nothing points to an improvement.
- **[F]** The hypothesis that T08 is stuck because of the doubled line is **not supported**: T08 seeds 1001 and 1002 fail the same way when the line is shown as written.
- **[F]** On T04 and T08 the first answer always writes `replaceAll('\\', …)` in the raw JSON, two backslashes: JSON decodes it to `'\'`, an unterminated string. Valid code needs four. Shown the doubled line, the next answer of T04 drops this form altogether in s01 and s03. Shown the real line, T04 repeats the two backslashes, and two of three seeds write four at the third attempt.
- **[I]** The probable root cause is the transport, code inside a JSON string, rather than the repair of the code: the answer needs one more level of escaping than the model writes. Truthful feedback does not say so.
- **[H]** The doubled line helped by accident: it showed code that looks correct and is flagged, which led T04 to avoid the construct. Not tested.
- **[F]** The first answers of T02 seed 1002 and T08 seed 1000 differ from s03 under the same seed and prompt, after a different preceding request. **[H]** Ollama's prompt cache makes a run depend on what ran before it. Pairing holds between full series run in the same order (30/30, three times); a replay must check it, and these two runs are not paired.

## Proposed next steps (not done)

1. ~~Undo TAP escaping in load-error lines (record version 4) and replay the 9 runs listed above.~~ **Done 2026-11-29**, above. The version 4 contract is kept because it shows what the model wrote, not because it scores better.
1. Test a transport without JSON string escaping for code. It is a structural change (S), so it needs its own lever level.
2. ~~Compare T09 seed 1000's raw answer with ADL's parser.~~ **Done 2026-11-30:** the parser is faithful, the model splits the answer at a backslash (ADR-0003).
3. Decide, in an ADR, what V does with an answer identical to the one it rejected (9 of 36 retries).

## Not verified

- **[H]** Recall of public fixes, and Ollama's prompt-prefix cache, as in s01.
