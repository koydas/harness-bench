# ADR-0002: What each lever level means, operationally

- **Date:** 2026-11-27
- **Status:** Proposed (to revisit after the first series) — amended 2026-11-27 (feedback contract, host pinning), 2026-11-28 (load-error excerpt), 2026-11-29 (code shown as written), 2026-12-02 (model timeout, relative paths), 2026-12-16 (Ollama runner)

## Context

A configuration `{C, S, V, M}` is only comparable across runs if each level has a precise definition that a reader can check in the code. The inventory ([`docs/inventory.md`](../inventory.md) §3.2, §3.4, §4) lists what ADL and ai-dev-tools offer per lever. This ADR fixes the levels used by the runner (`src/levers.mjs`).

## Decision

The same files are shown to the model in every configuration: the files the issue names, as ADL's `buildFileContext` reads them (whole, or withheld past 8,000 characters). Showing the code is not a lever.

| Lever | Level | Meaning |
|---|---|---|
| **C** — persistent context | `0` | Issue only. |
| | `1` | Plus the task's `context/` directory (the repository's `CLAUDE.md` / `AGENTS.md` and the ADRs the fix relied on), appended to the system prompt. |
| **S** — structural constraints | `0` | A generic system prompt: "return JSON `{summary, changes: [{target_path, file_content}]}`". |
| | `1` | ADL's generation prompts (`prompts/generation-system.md`, `generation-user.md`) through `buildGenerationContext`: output schema, 6-file limit, preservation rule, dependency allowlist, blocked protocol. |
| **V** — closed verification | `0` | The first parseable answer is the patch. |
| | `1` | ADL's deterministic guards (`validateAiOutput`, then `findGeneratedViolations`). A rejection is sent back to the model with the rule that fired, up to 3 attempts. |
| | `2` | `1`, plus the fixture's visible tests run on the patched copy; a failure is sent back with the test output, same 3-attempt cap. |
| **M** — model | — | `{ base_url, model, reasoning_effort }`. One runtime per series. |

Pinned per run: `seed`, `temperature`, `max_tokens`. A series is `k` runs per task with seeds `seed, seed+1, …, seed+k-1`.

**Simulated human interventions** are counted, not simulated by a person: `rejections` (guard verdicts sent back), `resends` (all feedback turns, guard or tests), and `escalated` (the attempt cap was reached without an accepted patch: the case a human would have to take over).

The hidden tests are the oracle and are never shown or sent back, at any level.

## Alternatives Considered

- **S0 without file context.** It would mostly measure "the model cannot see the code". Rejected: it inflates the S effect.
- **V with an LLM reviewer** (ADL's review stage). Deferred: it needs a PR-shaped input and a second model call per attempt. It is the natural `V3`.
- **C including `/learn`.** `/learn` does not exist yet (inventory §4). Deferred as `C2`.

## Consequences

- ✅ Each level maps to a function call that is either made or not.
- ⚠️ `V2` uses the visible tests of the fixture, which a model can overfit. The hidden tests include adversarial cases for that reason.
- ⚠️ `S1` also changes the wording the model sees (ADL's prompt is long). An S effect is therefore "ADL's structure", not "structure in general".

## Amendment (2026-11-27): what V sends back, and the host a series runs on

**Context.** Series `s01` ([analysis](../../results/s01-all-on-qwen3-14b/s01-all-on-qwen3-14b-2026-11-27T2005/ANALYSIS.md)) found three defects of the bench, not of the configuration. V2 sent back the last 4,000 characters of the TAP output, which on T09 held Node stack frames and not the failing test. Guard and test feedback did not restate the output shape: T09 repeated `changes[1] missing non-empty target_path` five times. And the power mode changed during the series, so wall times mixed two throughputs (11.9 and 20.3 output tokens/s).

**Decision.**

- **Test feedback (V2)** is a summary of the failing tests (`src/feedback.mjs`), not the tail of the output: per top-level `not ok` test, its name, the error, `expected` / `actual` when the assertion gives them, and the first frame inside the repository, relative to the copy. A load-time error (syntax, missing module) printed before the failure is kept. The summary is capped at 3,000 characters and ends with "… and N more failing test(s)". It falls back to the end of the output only when no `not ok` line is found. The hidden tests are still never run or quoted before the oracle.
- **Every feedback turn** (unreadable JSON, guard, tests) ends with the output shape the model must return, the same text as the S0 prompt (`OUTPUT_SHAPE`), and the requirement that every change carry a non-empty `target_path` and the full file content. Guard messages themselves are still ADL's, verbatim.
- **Host.** Every run records the power mode and power source at its start and its end (`pmset -g`, `pmset -g batt`; `src/host.mjs`). A series config may pin them (`"host": { "power_mode": …, "power_source": … }`): `bin/series.mjs` refuses to start on another host state and stops (exit 2) if it changes between runs. The scorecard shows the modes seen and warns when they are mixed.
- **Records** carry `record_version: 2`. `s01` records are version 1.

**Consequences.**

- ⚠️ The restated shape and the test summary change what the model reads at V ≥ 1. A V effect measured with version 2 records is not comparable with `s01`; `s01` stays as the record of version 1 and is not rerun under the new contract.
- ⚠️ Restating the shape is itself a structural constraint delivered through V. It is applied at every S level, so S still varies only the generation prompts; an S × V interaction on recovery remains possible and is not isolated.
- ✅ Wall time, p50 / p95 and tokens per second are comparable within a pinned series. Resolution, rejections and tokens never depended on the host.

## Amendment (2026-11-28): load-time errors keep Node's excerpt

**Context.** Series `s02` ([analysis](../../results/s02-all-on-qwen3-14b/s02-all-on-qwen3-14b-2026-11-28T0438/ANALYSIS.md)) gave the same first answer as `s01` in 30 of 30 runs, so its two PASS → FAIL flips (T04 seed 1002, T10 seed 1000) come from the feedback turns. Both were syntax errors. The raw tail of `s01` showed Node's excerpt, the source line with a caret under the fault, and the model fixed it in one resend. The `s02` summary kept at most the line, never the caret, and nothing at all for a single `^`; the next answers kept the same syntax error.

**Decision.** For a load-time error, the summary keeps Node's excerpt as Node prints it: up to three source lines before the caret line, and the caret line, dedented together so the caret stays in its column. The rest of the 2026-11-27 contract is unchanged. Records carry `record_version: 3`.

**Consequences.**

- ✅ Replayed alone (same seed, same first answer), both runs pass at the second attempt, as in `s01` ([replays](../../results/s02-all-on-qwen3-14b/s02-all-on-qwen3-14b-2026-11-28T0438/replay-caret/)). Two runs do not isolate the excerpt: any change of prompt also changes the sampled answer. `s03` resolves the same 12 runs as `s01`. They ran before the version bump, so their records say `record_version: 2` although they used this contract.
- ⚠️ Version 3 records are not comparable with version 2 on V. `s02` stays as the record of version 2.
- ⚠️ The T09 loop (`changes[1] missing non-empty target_path`) and verbatim repeated answers are not addressed here.

## Amendment (2026-11-29): code is shown as the model wrote it

**Context.** Series `s03` ([analysis](../../results/s03-all-on-qwen3-14b/s03-all-on-qwen3-14b-2026-11-29T2156/ANALYSIS.md)) showed that Node's TAP reporter doubles backslashes in its `# ` lines, and that the summary undid it in test names only. In all three series, 9 runs were shown a line they had not written, for T04 and T08 a valid line flagged as a syntax error.

**Decision.** TAP escaping (`\\`, `\#`) is undone in load-error lines and in quoted diagnostic values (`error`, `expected`, `actual`), and a leading tab is restored. Records carry `record_version: 4`.

**Consequences.**

- ⚠️ It does not score better: replayed, the 9 runs resolve 3 against 5 in `s03`. It is kept because feedback that misquotes the code is a defect of the instrument; tuning the wording to the score of these tasks would overfit them.
- ⚠️ The first answers of 2 of the 9 replays differ from `s03` (same seed, same prompt, another preceding request). Pairing holds between full series run in the same order; a partial replay must check that its first answers match.
- ⚠️ Version 4 records are not comparable with earlier ones on V. No full series has run under version 4 yet.

## Amendment (2026-12-02): every answer is recorded, and feedback holds no random path

**Context.** The `s05` series ([analysis](../../results/s05c-c0s0-qwen3-14b/s05c-c0s0-qwen3-14b-2026-12-01T0901/ANALYSIS.md)) found two defects of the bench. Node's `fetch` drops a response whose headers take over 300 s, although the call sets 600 s: at about 26 output tokens/s an answer that runs to `max_tokens` (8192) takes about 315 s, so it was recorded as `fetch failed` and `finish_reason: length` could not be seen (6 runs in `s05`, all T09). And a load error naming a file of the grading copy gave its absolute path, with a random directory name (`eval-grader-XXXXXX`): the model read another text in every replay of the same run (one T05 run in `s04c`, `s05a`, `s05b`, `s05c`).

**Decision.**

- Model calls go through `node:http`, with the configured timeout (600 s) as the only limit.
- Every mention of the grading copy in test feedback is relative to it: in load errors, frames and the raw tail.
- A derived V level reproduces a recorded model error when it reaches the failed call (ADR-0004, Decision 2).
- Records carry `record_version: 7`.

**Consequences.**

- ✅ A truncated answer is recorded with its `finish_reason`, not lost as a model error.
- ⚠️ Answers that took more than 300 s now reach the oracle or the guards: a version 7 series can differ from version 6 on T08 and T09 without any lever change.
- ⚠️ Version 7 is not comparable with version 6 on the feedback text of the runs that had a leaked path. A new V2 baseline is needed before comparing.

## Amendment (2026-12-16): the Ollama runner is recorded, and can be pinned

**Context.** `runtime: "ollama"` does not name the inference engine. On Apple Silicon, Ollama 0.40.16 serves the bare `gemma4:e4b` tag on its `mlx` runner, which ignores the seed even at temperature 0, and `gemma4:e4b-it-q4_K_M` on `llamacpp`, which honours it; `qwen3:14b` runs on `llamacpp` ([proposal](../proposals/gemma4-e4b-as-lever-m.md), points 1 and 2). An Ollama update can move a model to another runner with no change in the config. Like the power mode before the 2026-11-27 amendment, the engine was a hidden variable.

**Decision.**

- For an `ollama` runtime, every run reads `/api/ps` at both ends and records the loaded model's `runner`, `context_length` and `size_vram` as `runtime_state: { start, end }`. `start` is `null` before the first call of a series loads the model; `null` also means the server could not be read. Other runtimes record `null`.
- A config can pin the engine with `runner` (e.g. `"llamacpp"`). The runner is only known once a call has loaded the model, so the series checks it after every run, the first included, and stops on another runner or an unreadable one. It does not check before the first run.
- `runner` enters the recorded `config` only when pinned. An unpinned series records the same `config` keys as version 7, so `compare.mjs` still pairs it with version 7 series; a pinned one is only compared with series pinning the same runner.
- The summary and the scorecard list the runners seen; more than one is flagged.
- Records carry `record_version: 8`. No message to the model changes.

**Consequences.**

- ✅ A run on the wrong engine is visible in its record, and stops a pinned series after one run.
- ✅ Version 8 changes nothing the model sees: unpinned results stay comparable with version 7.
- ⚠️ A pinned series can keep one run made on the wrong runner (the first) before it stops; that run is in `runs.jsonl` with its `runtime_state` and must be dropped before analysis.
- ⚠️ `runtime_state.start` is `null` on the first run of every series, by design; only `end` says which runner served the run.
