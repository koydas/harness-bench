# Reproducibility

This guide reproduces the evaluation workflow, not the exact sampled text of a historical run. See the [experimental report](EXPERIMENTAL-REPORT.md) for findings and limitations.

## 1. Reference environment

The reference environment comes from the [initial inventory](inventory.md) and the [s06 baseline summary](../results/s06a-v7-baseline-qwen3-14b/s06a-v7-baseline-qwen3-14b-2026-12-03T0534/summary.json). The inventory records the installed software at the start of the programme; it is not a per-run software inventory.

| Component | Reference |
|---|---|
| Bench | `b25ed2a5373d4de2b0104885c95b00f1ebec8d17` (study snapshot, including runner v7) |
| ADL dependency | `b3ca40262c4d64ce305053fe9b89662aec6b2081`, clean checkout |
| Corpus digest | `cec2c64546c8e33b15da3a553a2b79d265f0e2096bb97569cd9db78f11c52c2e` |
| Node.js | v26.13.0 in the inventory; bench requires >=24 |
| Runtime / model | Ollama 0.40.16 in the inventory; `qwen3:14b`, Q4_K_M (14.8B parameters, 9.3 GB) |
| Model artifact | Exact weight digest not recorded in published summaries; the model tag alone is not immutable |
| Host | Apple M5 Pro, 24 GiB unified memory, macOS 26.7.3 (inventory) |
| Host pin | High-performance mode, AC power (s06 and s07 configs) |
| Inference | Temperature 0.7; max output tokens 8192; reasoning off; JSON with `json_object` response format |
| Seeds / order | Seeds 1000–1002, tasks in runner order, sequential calls; s07 extends to 1008 |

Historical caveat: [s06](../results/s06a-v7-baseline-qwen3-14b/s06a-v7-baseline-qwen3-14b-2026-12-03T0534/ANALYSIS.md) ran at HEAD `1e9ac82` plus the uncommitted v7 changes; [s07](../results/s07a-seeds-c1s1-qwen3-14b/s07a-seeds-c1s1-qwen3-14b-2026-12-04T1208/ANALYSIS.md) ran on clean tree `9447bb8`. The snapshot above contains the committed v7 implementation, not an assertion that the original s06 working tree is identified by that SHA alone. The underlying analyses record those distinctions.

## 2. Set up and verify the evaluator (no model required)

Run in a disposable development workspace with Git and a supported Node.js version. Access to the bench repository is required.

```bash
git clone https://github.com/koydas/harness-bench.git
git clone https://github.com/koydas/autonomous-dev-loop.git
cd autonomous-dev-loop
git checkout --detach b3ca40262c4d64ce305053fe9b89662aec6b2081
export ADL_ROOT="$PWD"
cd ../harness-bench
git checkout --detach b25ed2a5373d4de2b0104885c95b00f1ebec8d17
node --version
git -C "$ADL_ROOT" rev-parse HEAD
git -C "$ADL_ROOT" status --porcelain
npm test
npm run check:oracle
```

Both package manifests declare no external npm dependencies. No model endpoint or API key is needed for these checks. Leave `ADL_CONFIG_DIR` unset: the runner supplies its own overlay and rejects a conflicting value.

Expected at the study snapshot (reported in PR #1, not a fresh execution here):

- 36 runner tests pass using scripted model responses and the real ADL modules.
- All 10 oracle checks pass: every reference fix passes, every unchanged fixture fails the hidden tests, and all three adversarial shortcuts fail.
- Oracle self-check also reports if a V1 guard rejects the human reference; that diagnostic is not a failure of the oracle.

The fixture and grader digests are validated before each series. Do not re-pin a modified corpus to make it match: a changed corpus is a new dataset.

## 3. Live inference: smoke test, then the comparison

Start a local Ollama server on port 11434 with `qwen3:14b` installed. Record the installed runtime and model identity before running (for a fresh setup, `ollama pull qwen3:14b` obtains the current tag, which may not match the historical weights).

```bash
ollama --version
ollama list
ollama show qwen3:14b
curl -fsS http://127.0.0.1:11434/v1/models
pmset -g
pmset -g batt
```

The published s06 configs pin macOS high-performance mode and AC power. Ensure the host actually reports those conditions; the runner refuses a mismatch or stops if either condition changes. On another host, use a local copy of the config with appropriate host settings and a different series ID; report it as a new experiment, not an exact reproduction of the original timing.

Check that the runtime/model pair honours the seed: 4 short calls with the first prompt of T01, no oracle. Exit 0 means the seed is honoured. Exit 1 means it is not, and series that pair runs by seed are not meaningful on that pair. Exit 2 means the check is inconclusive (`check inconclusive (capped)`, `check inconclusive (model error)` or `check inconclusive (empty answer)`): no verdict on the pair, rerun it, with a larger `--max-tokens` when capped. Exit 3 means a usage or config error (missing `--config`, unknown option, unreadable or invalid config, unknown `--task`, a task whose first prompt cannot be built, invalid `--max-tokens`): one line on stderr, no model call. Run it with the model already loaded: on 2026-12-16 the first answer after `gemma4:e4b-it-q4_K_M` loads differed from the next ones (see the [proposal](proposals/gemma4-e4b-as-lever-m.md), point 1), and the script says whether it loaded the model.

The answers are short: `max_tokens` 64, or 2048 when the config lets the model reason (`reasoning_effort` other than `none`, case ignored), because a reasoning model spends a short budget before its answer starts. A config without `reasoning_effort` counts as no reasoning and gets 64: for a model that reasons by default, pass `--max-tokens <n>` (a positive integer, digits only), which overrides the default. Each answer is printed with its `finish_reason`; an empty answer, cut at the cap or ended by the model, is reported as inconclusive (exit 2), not as a seed result.

```bash
node bin/check-seed.mjs --config configs/s06a-v7-baseline-qwen3-14b.json
```

A single smoke run checks the entire path (including the final oracle):

```bash
node bin/series.mjs --config configs/s06a-v7-baseline-qwen3-14b.json --task T03-anthropic-prompt-caching --k 1 --out results/local-smoke
```

Historical T03 passed at seed 1000. A new sample is not guaranteed to pass; correct plumbing means a run record, summary and scorecard are produced. This partial series has a different dataset digest from the full corpus.

For the full v7 comparison, run each series separately, on the same host and loaded model:

```bash
node bin/series.mjs --config configs/s06a-v7-baseline-qwen3-14b.json
node bin/series.mjs --config configs/s06b-v7-v0-qwen3-14b.json
```

For the repeatability controls use `configs/s06c-v7-v0-repeat-qwen3-14b.json` then `configs/s06d-v7-baseline-repeat-qwen3-14b.json` with the same command. The four seed extension configs are `configs/s07a-seeds-c1s1-qwen3-14b.json` through `configs/s07d-seeds-c0s0-qwen3-14b.json` (see [ADR-0005](adr/0005-seed-noise-study.md) for order and pooling). The original ablation matrix used earlier record versions; running s05 configs on v7 measures new cells rather than exactly recreating that historical study.

| Expected historical result | [s06a, V2](../results/s06a-v7-baseline-qwen3-14b/s06a-v7-baseline-qwen3-14b-2026-12-03T0534/SCORECARD.md) | [s06b, V0](../results/s06b-v7-v0-qwen3-14b/s06b-v7-v0-qwen3-14b-2026-12-03T0656/SCORECARD.md) |
|---|---:|---:|
| Resolved / all runs | 10/30 | 3/30 |
| Resolution / scored runs | 10/30 | 3/29 |
| Model errors | 0 | 1 |
| Total run wall time | 73.7 min | 33.0 min |

These are reference observations, not acceptance thresholds for a different runtime or host.

## 4. Audit the artifacts

Each series writes a timestamped directory containing:

- `summary.json`: configuration, ADL SHA/dirty flag, dataset digest, host and aggregate metrics.
- `SCORECARD.md`: generated human-readable metrics; the denominator of `resolution_rate` excludes model and oracle errors.
- `runs.jsonl`: per-task/seed verdicts, fixture and grader digests, attempts, calls, timings, token counts, feedback and model transcripts.

The repository includes selected summaries, scorecards and analyses; `runs.jsonl` intentionally remains local (see [gitignore](../.gitignore)). Thus aggregate results and evaluation code can be inspected, and new runs can be generated, but independent reconstruction of every original verdict, transcript comparison and derived V replay is not possible from the committed artifacts alone. `bin/derive-v.mjs` and `bin/first-answers.mjs` require those raw records.

For a future public release, a reviewed, sanitized task/seed-level export could make denominator counts and transitions independently auditable without exposing raw transcripts. Do not treat a sanitized export as byte-for-byte replay data.

Compare only compatible dataset/ADL hashes, record versions, model/runtime, inference settings and host conditions; record exceptions explicitly. See [metrics](metrics.md), [corpus](corpus.md) and [ADR-0002](adr/0002-lever-levels.md).

This is offline evaluation, not a deployed monitoring or training pipeline. PR #1 reports local checks; there is no CI certification of the historical experiments.
