# s01 — analysis (C1 S1 V2, qwen3:14b on Ollama)

Companion to [`SCORECARD.md`](SCORECARD.md). **[F]** observed, **[H]** hypothesis, **[I]** interpretation.

## Headline

- **[F]** 12 of 30 runs resolved (40 %). Every task gives the same verdict on its 3 seeds (consistency 100 %, std-dev across seeds 0): the variance is in the cost of the loop (1 to 3 attempts), not in the outcome.
- **[F]** No regression and no tampering on any submitted patch. 11 runs escalated (no accepted patch after 3 attempts); 19 patches were accepted by V2, of which **7 failed the hidden tests (37 % of accepted patches)**.
- **[I]** It is a baseline, not a result: the thesis is about differences between configurations, and this is the only one run so far.

## Where verification held, and where it did not

| Task | Outcome | What the transcripts show |
|---|---|---|
| T02, T04, T10 | 3/3, 1 to 3 attempts | **[F]** V's loop recovered failures: these runs needed 1 to 2 resends. T10 also passes its adversarial cases. |
| T03 | 3/3, first attempt | **[I]** The issue nearly states the patch: the platform had nothing to do. |
| T05 | 0/3 (2 accepted, 1 escalated) | **[F]** Accepted patch reads `models.yaml` with `Deno.readTextFile` on a wrong path, catches the error and **falls back to hard-coded defaults**: visible tests pass, the adversarial hidden test fails. **[I]** V2 cannot see a missing feature hidden behind a fallback. |
| T06 | 0/3, all escalated | **[F]** 8 of 9 resends are `unresolved_import` (mongoose, declared only in the service manifest) and `mass_deletion` — the two rules that also reject the human fix. **[I]** A pure cost of V: a false positive of ADL's guards on a monorepo layout. |
| T07 | 0/3, all accepted first time | **[F]** Regexes match `node://…` instead of `node:…`: nothing resolves. The visible tests cover `discover-services.js`, never the new file. **[I]** V2 checks only what existing tests cover; on new code it checks nothing. |
| T08 | 0/3 (2 accepted, 1 escalated) | **[F]** The stages call `parseJsonResponse(raw)` without importing it (`ReferenceError` at run time). V1 checks import specifiers, not undeclared identifiers; the visible tests only cover the shared parser. Caught by the bench's static hidden check. |
| T01, T09 | 0/3, all escalated | **[F]** Loops on test failures (T01: a syntax error, then regressions) and on `changes[1] missing non-empty target_path` (T09, 5 times, never fixed). |

**[I]** In this configuration, closed verification is not an on/off property: it is worth the coverage of the visible tests, and it can block a correct solution. The next series should measure V with its coverage, not only as a level.

## Defects of the bench found by this series

All three are fixed for `s02` (ADR-0002 amendment of 2026-11-27, `record_version` 2). This series keeps the version 1 behaviour described here and is not rerun.

1. **[F]** V2 sends back the **last 4,000 characters** of the TAP output (`runVisibleTests`, `src/runner.mjs`). On T09 that tail is mostly Node stack frames: the failing test's name and assertion are not in it. Fix: send the names of the failing tests and their first assertion message. **Fixed:** `src/feedback.mjs` sends, per failing test, its name, error, expected / actual and first repository frame; on s01's T01 answer it surfaces the syntax error, on T09 the failing assertions.
2. **[F]** ADL's guard messages are sent verbatim. "changes[1] missing non-empty target_path" names the field without the expected shape; this model never recovered from it. **[H]** Restating the output schema with the rejection would change T09's outcome. That is an S/V interaction worth measuring, not a fix to slip in unannounced. **Fixed, announced:** every feedback turn now restates the output shape (ADR-0002 amendment). Guard messages stay ADL's, verbatim.
3. **[F]** The power mode changed during the series (switched to "performance" after the first run). Throughput on comparable work went from 11.9 to 20.3 output tokens/s. Wall-time figures of s01 are therefore not homogeneous; resolution, rejections and tokens are unaffected. Fix: record the power mode (`pmset -g`) in every series and pin it like the runtime. **Fixed:** `src/host.mjs` records it at both ends of each run; `configs/s02-all-on-qwen3-14b.json` pins high-performance on AC power.

## Not verified

- **[H]** The repositories are public and recent; a model may recall a fix instead of deriving it. Not measurable here.
- **[H]** Ollama's prompt-prefix cache may lower the wall time of a run whose system prompt matches the previous one.
