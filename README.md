# harness-bench

A bench for one thesis: **the reliability of an agentic development system is a property of the platform around the model, not of the model.**

The platform is split into levers, varied one configuration at a time on the same tasks:

| Lever | Here |
|---|---|
| **C** — persistent context | the repository's `CLAUDE.md` / `AGENTS.md` and ADRs, or nothing |
| **S** — structural constraints | autonomous-dev-loop's generation prompts (schema, limits, preservation rule), or a generic prompt |
| **V** — closed verification | autonomous-dev-loop's write guards, then the visible tests, each sending the patch back (3 attempts) |
| **M** — model | any OpenAI-compatible endpoint (Ollama, mlx-lm, Groq, …), one runtime per series |

Levels are defined in [ADR-0002](docs/adr/0002-lever-levels.md). The bench imports [autonomous-dev-loop](https://github.com/koydas/autonomous-dev-loop)'s pure modules and grader from a pinned checkout and composes them ([ADR-0001](docs/adr/0001-drive-autonomous-dev-loop-from-outside.md)); hidden tests are the oracle.

## Run

```bash
npm test                                   # runner tests (scripted model, no endpoint)
node bin/check-oracle.mjs                  # every task: reference passes, fixture fails, gamed patch fails
node bin/series.mjs --config configs/s01-all-on-qwen3-14b.json [--task <id>] [--k 3]
```

`ADL_ROOT` points at the autonomous-dev-loop checkout (default `~/dev/autonomous-dev-loop`); its SHA is recorded in every run.

## Layout

```
src/            runner (levers, model client, ADL loading, metrics, scorecard)
bin/            series, oracle self-check, task authoring helpers
configs/        one file per series
tasks/          the corpus (docs/corpus.md)
adl-config/     ADL_CONFIG_DIR overlay: fixtures judged by ADL's protected-path floor only
results/        one directory per series run: runs.jsonl, summary.json, SCORECARD.md
docs/           inventory (phase 0a), ADRs, corpus, metrics, proposals for other repositories
```
