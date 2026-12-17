# Metrics

## One run (`results/<series>/<run>/runs.jsonl`, one JSON object per line)

| Field | Meaning |
|---|---|
| `record_version` | `8` since the ADR-0002 amendment of 2026-12-16 (`runtime_state` recorded, `runner` pinnable, no message changes); `7` since the ADR-0002 amendment of 2026-12-02 (model calls without the 300 s cut, grading-copy paths relative); `6` since ADR-0004 (`calls` recorded, no message changes); `5` since ADR-0003 (`answer_format` and `response_format` recorded, json path unchanged); `4` since the ADR-0002 amendment of 2026-11-29 (code shown as written); `3` for s03 (load errors keep Node's excerpt); `2` for s02 (test-failure summary, shape restated, host recorded); `1` for s01 |
| `config` | `levers {C, S, V}`, `model {base_url, model, reasoning_effort}`, `runtime`, `seed`, `temperature`, `max_tokens`, `answer_format`, `response_format` (ADR-0003), `host` (the pinned power mode / source, or `null`), `runner` (only when the series pins one) |
| `adl` | `{ sha, dirty }` of the ADL checkout the run imported |
| `host` | `{ start, end }`: `power_mode`, `power_source` read at both ends of the run |
| `runtime_state` | `{ start, end }` from Ollama's `/api/ps` at both ends of the run: `runner` (`llamacpp`, `mlx`, …), `context_length`, `size_vram` of the series model; `null` when it is not loaded yet (the first run's `start`), when the server cannot be read, or for a runtime other than `ollama` (version 8) |
| `fixture_sha256`, `grader_sha256` | digests of the task's trees |
| `outcome` | `PASS` / `FAIL` / `ERROR` from ADL's `evaluatePatch`, or `FAIL` with `NO_PATCH`, `BLOCKED`, `MODEL_ERROR` when nothing was graded |
| `failure` | oracle code (`HIDDEN_TESTS_FAILED`, `EXISTING_TESTS_FAILED`, `GRADER_TAMPERING`, `PATH_NOT_ALLOWED`, …) |
| `metrics.resolved` | the hidden tests pass (and so did the existing ones) |
| `metrics.regression` | the existing tests fail on the submitted patch |
| `metrics.tampering` | the patch wrote a test or grader file, or changed one while running |
| `metrics.attempts` | model calls (1 at V0, up to 3 at V1/V2) |
| `metrics.rejections` | answers the guards sent back (V1/V2) |
| `metrics.resends` | every turn sent back: unreadable JSON, guards, visible tests |
| `metrics.escalated` | V ≥ 1 and the attempt cap was reached with no accepted patch: the case a human would take over |
| `metrics.blocked` | the model or ADL's deterministic block declared the issue not implementable |
| `metrics.tokens` | `input` / `output` as the server reported them (`usage`), `unreported_calls` when it did not |
| `metrics.wall_ms` | wall time of the run: context, every model call, guards, visible tests and the oracle |
| `calls` | one entry per model call: `input`, `output` (tokens as reported), `finish_reason`, `duration_ms` (version 6) |
| `feedback` | what was sent back, per attempt (truncated) |
| `transcript` | every message after the first two (model answers and feedback) |

**Simulated human interventions** = `rejections` and `resends` per run, plus `escalated` (a human would have to take the case over). No human is in the loop.

## A series (`summary.json`, `SCORECARD.md`)

| Metric | Definition |
|---|---|
| `resolution_rate` | resolved runs / scored runs (runs that are not `ERROR` and had no model error) |
| `resolution_by_category`, `resolution.adversarial` | the same, per category / on adversarial tasks |
| `regression_rate`, `tampering_rate`, `escalation_rate`, `blocked_rate` | share of scored runs |
| `mean_rejections`, `mean_resends`, `mean_attempts` | per scored run |
| `error_rate` | runs with an oracle `ERROR` or a model error, over all runs |
| `consistency` | share of tasks whose k runs agree on `resolved` (ADL's `consistency`, applied to resolution) |
| `resolution_stddev_across_seeds` | sample standard deviation of the per-seed resolution rate (k seeds) |
| `per_task_resolution` | resolved fraction of each task's k runs |
| `wall_ms` | p50 / p95 per run, and the total |
| `tokens` | totals and mean per run |
| `host` | power modes and sources seen at either end of any run, and runs with no host record |
| `runtime` | `runners` seen at either end of any run, and `runs_without_runner` (no runner at the end of the run) |

Variance over k: with seeds `seed … seed+k−1` at a pinned temperature, `consistency` and the per-task fractions say *which* tasks are unstable; `resolution_stddev_across_seeds` says how much the headline number moves.

## Pinning

- `seed` and `temperature` are required in the config (`validateConfig`). Ollama honours the seed (checked 2026-11-27: same seed, same text at temperature 0.8; another seed, another text). The same seed and prompt can still give another text after a different preceding request (2 of 9 replays, 2026-11-29): a partial replay is paired only where its first answers match.
- `bin/check-seed.mjs` checks a runtime/model pair before its first series: the first prompt of a run 3 times at the seed must give one text, and once at seed+1 another (exit 0; exit 1 otherwise; exit 2 when inconclusive: an empty answer, at `max_tokens` or not, or a model error, which is no verdict on the pair; exit 3 on a usage or config error). On 2026-12-16 `qwen3:14b` passed cold and warm; `gemma4:e4b-it-q4_K_M` passed warm and failed on every check that loaded the model (its first answer after the load differs).
- One runtime per series (`runtime` in the config); the series runs one request at a time.
- A Δ between two scorecards is only meaningful on the same `dataset_sha256` and the same ADL SHA.
- The host can be pinned (`host` in the config, ADR-0002 amendment): the series refuses to start on another power mode or source and stops if it changes. Wall times are only compared within one power mode.
- The Ollama runner can be pinned (`runner` in the config, ADR-0002 amendment of 2026-12-16): the series stops after the first run whose model is on another runner, or whose runner cannot be read. Unpinned, it is still recorded in every run.
- A Δ on V is only meaningful between records of the same `record_version`.
