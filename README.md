# harness-bench

A controlled evaluation harness for measuring the reliability of agentic software development systems: **how much do context, structural constraints and closed-loop verification contribute when the model is held fixed?**

This is an LLM evaluation and reliability engineering project (offline LLMOps). Its research thesis is that reliability depends on the platform around the model. The first studies test the platform side only, using one local model.

## Key findings

Qwen3 14B on Ollama, ten real software tasks, three seeds per task; errors counted as unresolved.

| Configuration (s06, fixed C1 S1) | Resolved / all runs | Regressions / scored runs | Escalations / scored runs |
|---|---:|---:|---:|
| Initial answer (V0) | 3/30 (10.0%) | 21/29 | 0/29 |
| Guards + visible-test feedback (V2) | 10/30 (33.3%) | 0/30 | 15/30 |

**+23.3 percentage points (3.33x resolved runs)** in this comparison, at approximately 3x total tokens and 2.2x wall time. One V0 run had a model error. See [s06 analysis](results/s06a-v7-baseline-qwen3-14b/s06a-v7-baseline-qwen3-14b-2026-12-03T0534/ANALYSIS.md) for repeatability (30/30 outcome agreement per repeated configuration).

In the separate 12-cell study, all levers on (C1 S1 V2) beat all off (C0 S0 V0), 10/30 vs 3/30. Individual C, S and general V effects were inconclusive after the seed-noise study; the gain shrinks to +2/18 when the four JSON-escaping tasks are excluded. The result does not generalize across models or establish production safety.

- [Experimental report](docs/EXPERIMENTAL-REPORT.md) — full ablation, rejected hypothesis, seed variability, trade-offs and limitations.
- [Reproducibility guide](docs/REPRODUCIBILITY.md) — pinned dependency, dataset, runtime, commands and audit limitations.

## How it works

| Lever | Levels |
|---|---|
| **C** — persistent context | Repository's `CLAUDE.md` / `AGENTS.md` and ADRs, or no additional context |
| **S** — structural constraints | ADL generation prompts (schema, limits, preservation rules), or a generic prompt |
| **V** — closed verification | V0 initial answer; V1 write guards; V2 guards + visible tests; up to three attempts at V1/V2 |
| **M** — model | OpenAI-compatible endpoint (Ollama, mlx-lm, Groq, …); one runtime per series |

```mermaid
flowchart TD
    A[Versioned task corpus] --> B[Context and prompting C/S]
    B --> M[LLM inference]
    M --> D{Verification V}
    D -->|Rejected, retries left| M
    D -->|Candidate patch| E[Independent oracle]
    D -->|No accepted patch| F[Run record]
    E --> F
    F --> G[Summary and scorecard]
```

The final oracle evaluates existing and hidden tests; hidden tests never reach the model or its feedback. V0 bypasses the retry gates. An isolated grader, SHA-256 fixture/grader pinning and explicit run configurations support controlled comparisons. The bench composes [autonomous-dev-loop](https://github.com/koydas/autonomous-dev-loop)'s pure modules rather than modifying ADL ([ADR-0001](docs/adr/0001-drive-autonomous-dev-loop-from-outside.md), [ADR-0002](docs/adr/0002-lever-levels.md)).

## Run

Follow the [setup and reproduction steps](docs/REPRODUCIBILITY.md) first (Node >=24; pinned ADL checkout; `ADL_ROOT` set). Then:

```bash
npm test                                    # scripted model, no endpoint
npm run check:oracle                         # validate reference, fixture and adversarial shortcuts
node bin/check-seed.mjs --config configs/s06a-v7-baseline-qwen3-14b.json   # does this runtime/model pair honour the seed?
node bin/series.mjs --config configs/s06a-v7-baseline-qwen3-14b.json
```

`bin/check-seed.mjs` sends a run's first prompt 4 times (seed ×3, then seed+1) and exits 0 when the seed is honoured, 1 when it is not, 2 when the check is inconclusive (an empty answer, cut at `max_tokens` or not, or a model error: rerun), 3 on a usage or config error; run it before the first series on a new runtime/model pair. The full reference series takes about 74 minutes on the recorded host; the guide includes a single-task smoke test. The host pin is macOS high-performance mode and AC power.

## Compare two runs

```bash
node bin/compare.mjs results/s06b*/*/summary.json results/s06a*/*/summary.json
```

Pass two run directories or summary files in A, B order. The report gives B minus A.
Resolution rates exclude errors. The per-task counts and the noise screen include
all planned attempts, with errors unresolved. Inputs must match on dataset, k,
ADL revision and settings other than levers and starting seed.

The [ADR-0005](docs/adr/0005-seed-noise-study.md) screen uses the study corpus,
ADL revision and Qwen/Ollama settings at k=3. A change in C or S uses T=4.
V0 versus V2 with identical C, S and seeds uses T=3. At least two tasks
must contribute in the winning direction. Other contrasts are descriptive.
This screens individual differences only. Published summaries cannot verify
identical first answers or record versions.

## Resume an interrupted run

```bash
node bin/series.mjs --config configs/s01-all-on-qwen3-14b.json --resume <run-directory>
```

Use the printed directory and repeat any original `--task` and `--k` overrides.
Stop the previous process first. Each new run writes `plan.json` before inference.
Resume requires that plan, a clean matching ADL checkout, unchanged task inputs
and matching recorded conditions. Older runs without a plan cannot resume.
Duplicate, truncated or incompatible records stop the command before inference.
Completed attempts, including model errors, are retained. The final summary
and scorecard cover both retained and new attempts.

## Layout

```
src/            runner (levers, model client, ADL loading, metrics, scorecard)
bin/            series, oracle self-check, task authoring helpers
configs/        one file per series
tasks/          corpus (docs/corpus.md)
adl-config/     ADL_CONFIG_DIR overlay: fixtures judged by ADL's protected-path floor only
results/        selected summaries, scorecards and analyses (raw runs stay local)
docs/           report, reproduction guide, ADRs, corpus, metrics, inventory
```

## Evidence and limitations

[Corpus](docs/corpus.md) · [Metric definitions](docs/metrics.md) · [ADR index](docs/adr/README.md)

Historical predictions, failures and amendments are retained. Published-in-repository aggregates are inspectable, but raw transcripts are excluded by `.gitignore`; original per-run replay therefore requires local records. This project is not a training pipeline, and the reported experiments have not been independently certified.
