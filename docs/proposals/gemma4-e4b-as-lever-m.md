# Proposal: what a Gemma 4 E4B series needs first (not applied)

**Status:** not applied. This proposal does not change any code. Point 1 (b) and the asymmetry of point 3 were
verified on 2026-12-16, and a first series (`s08a`) was run the same day.

**Origin:** the `qwen3:14b` vs `gemma4:e4b` benchmark of 2026-12-16 in `mac-llm-stack`
(`docs/benchmarks/2026-12-16-qwen3-vs-gemma4/`, ADR 0006 of that repository). That benchmark measured file
summarizing and extraction through the MCP server, not patch generation, so it says nothing about resolution
rates here.

This proposal only lists what that work found that affects this bench. There are three points; the first one
blocks any Gemma series.

`src/compare.mjs` and `bin/compare.mjs`, cited in points 1 and 2, come from koydas/harness-bench#3, merged into
`main` on 2026-12-16.

Tags follow ADR-0005: **[F]** fact checked here, **[I]** inference, **[H]** hypothesis.

## 1. `gemma4:e4b` on Ollama ignores the seed

### Facts

- **[F]** On Apple Silicon, Ollama 0.40.16 serves `gemma4:e4b` with the **MLX** runner (`/api/ps` →
  `"runner": "mlx"`). The weights are an nvfp4 safetensors build (9.5 GB). It is not the Q4_K_M GGUF that
  published benchmarks use. `qwen3:14b` runs on the `llamacpp` runner.
- **[F]** Every request below used the same endpoint and fields as `src/model.mjs`: `/v1/chat/completions`,
  `reasoning_effort: "none"`, `max_tokens: 60`, and one fixed one-sentence prompt. They ran one at a time on
  2026-12-16.

  | Model | Settings | Calls | Result |
  |---|---|---|---|
  | `qwen3:14b` | seed 1000, T=0.7 | 2 | identical texts, as recorded in `docs/metrics.md` |
  | `gemma4:e4b` | seed 1000, T=0.7 | 3 | **3 different texts** |
  | `gemma4:e4b` | seed 1000, T=0.7 (second batch) | 3 | the 2nd and 3rd match, the 1st differs |
  | `gemma4:e4b` | seed 1000, **T=0** | 3 | the 2nd and 3rd match, the 1st differs |

- **[F]** `reasoning_effort: "none"` does switch Gemma's thinking off: no `reasoning` field, about 30 output
  tokens. The `think` setting of the model defaults to `true`.

### What it breaks

- **[I]** `docs/metrics.md` (Pinning) assumes that one seed gives one text. That assumption carries:
  - the pairing of V2 − V0 runs at the same seed;
  - the pairing of partial replays on their first answers;
  - the seed noise measured in ADR-0005.

  A Gemma series on this runner would mix model noise with run-to-run noise that nothing in the record can tell
  apart.
- **[H]** Even at T=0 the output changes, and identical texts tend to come in a row. The output may therefore
  depend on the previous request, for example through a prompt cache. The same effect was seen with qwen3 in
  2 of 9 replays (2026-11-29), but on MLX it seems systematic. This has not been measured beyond the 9 calls
  above.

### Proposal

- **(a) Determinism check before every series on a new runtime/model pair.**
  - What: a script (`bin/check-seed.mjs`) sends the first prompt of the first task 3 times with the series seed,
    then once with another seed.
  - Pass condition: the first 3 answers are identical and the 4th differs.
  - On failure: the series is refused, or recorded as `seed_honoured: false` and limited to descriptive output.
    `compare.mjs` already gives "Descriptive only" outside the calibration.
  - Cost: 4 short calls.
  - **Done** on 2026-12-16 as `bin/check-seed.mjs` (`src/seed_check.mjs`). It sends the first prompt of a run, as
    `runOne` builds it, with the config's format and temperature and `max_tokens` 64 (2048 for a config that lets the
    model reason, since 2026-12-17: a reasoning model left every answer empty at 64). On failure it exits 1: the
    series is refused by hand. An inconclusive check (an empty answer, cut at the cap or not, or a model error) exits 2
    and is rerun, not read as a failure. A usage or config error exits 3. Recording `seed_honoured` in the run is not
    implemented.
  - **[F]** First run of the script, same Ollama, T01, seed 1000, T=0.7:

    | Model | Model loaded by the check (cold) | Model already loaded (warm) |
    |---|---|---|
    | `qwen3:14b` | honoured, 2 checks out of 2 | honoured |
    | `gemma4:e4b-it-q4_K_M` | **not honoured, 3 checks out of 3**: the 1st answer differs, the 2nd and 3rd agree | honoured on every warm check (T01 twice, T02, T05, T07 twice) |

    A new prompt on the warm model (T02, T05, T07) is honoured, so the prompt cache is not the cause: the first call
    after a load is.
  - **[I]** A series starts on whatever model state it finds. The first run of a Gemma series (T01, seed 1000 in
    `s08a`) is likely the first call after a load, so a replay of it on a warm model can answer differently. The
    other 29 runs of `s08a` followed a warm call.
  - **[H]** One warm-up call before the first run of a series would remove the effect. Not implemented.
- **(b) Use the GGUF tag `gemma4:e4b-it-q4_K_M`, not `gemma4:e4b`.** This was verified on 2026-12-16 with the
  same script and the same Ollama:
  - **[F]** It loads on the `llamacpp` runner, at 100 % GPU.
  - **[F]** Seed 1000 at T=0.7 gives 1 distinct text out of 3. At T=0 it also gives 1 out of 3. Seed 1001 gives
    another text. This is the behaviour of `qwen3:14b`, run through the same script as a control.
  - **[F]** It is faster than the MLX build on the 5 tasks measured: 110 s vs 160 s for the same tasks.

    | | MLX `gemma4:e4b` | GGUF `gemma4:e4b-it-q4_K_M` |
    |---|---|---|
    | Generation | 58 to 90 tok/s | 74 to 104 tok/s |
    | Prompt reading | 980 to 1,070 tok/s | 2,090 to 2,750 tok/s |
    | Memory, `footprint` of the runner | 9.2 GB | 2.5 GB, plus a 5.5 GB file mapped from disk |

    `ollama ps` reports 561 MB for the GGUF build. That figure leaves the mapped weights out, so it cannot be
    used to compare the two builds.
  - **[F]** Extraction results are identical to the MLX build: E3 4/4, E4 64/64.
  - **[H]** The quality of patch generation is unknown, and that is what the series would measure.
  - The tag to put in a config is therefore `gemma4:e4b-it-q4_K_M`, with `runtime: "ollama"` and, once point 2
    is applied, the runner `llamacpp`.

## 2. Record the Ollama runner, not only `runtime: "ollama"`

- **[F]** `config.runtime` is `"ollama"` for both models. Behind it, the inference engine differs (`llamacpp`
  or `mlx`), and so does reproducibility (point 1).
- **[F]** `/api/ps` exposes `runner`, `size_vram` and `context_length` for the loaded model.
- **[I]** The engine is a hidden variable, just like the power mode was before `src/host.mjs`. Ollama can switch
  a model from one runner to another when it updates, with no config change on our side.
- **Proposal:**
  - Read `/api/ps` at both ends of a run, as `host` does, and record `runner` in each run.
  - Refuse to start a series on a runner other than the one in its config, if the config names one.
  - `compare.mjs` already refuses two runs whose `config` differs. Putting `runner` in the config extends that
    refusal for free.
- **Done** on 2026-12-16 (record version 8, [ADR-0002 amendment](../adr/0002-lever-levels.md)). One change from the
  proposal: the runner is only known once a call has loaded the model, so a pinned series is checked after each run,
  not before the first one. `runner` enters the config only when pinned, so unpinned series stay comparable with v7.
- **[F]** The ADR-0005 calibration in `compare.mjs` requires `model === 'qwen3:14b'`. A Gemma series could
  therefore never be scored as "calibrated" by mistake, even without this change.

## 3. Chat-template markers in the corpus

- **[F]** In `mac-llm-stack`, an Ollama log contained `<|im_start|>`/`<|im_end|>`. Sent as file content, these
  were tokenized as **real special tokens**: `qwen3:14b` replied "I'm just a language model…" instead of doing
  the task.
- **[F]** Measured by `prompt_eval_count` on `/api/generate` (raw), each of these counts as one special token:
  - for `qwen3:14b`: `<|im_start|>`, `<|im_end|>`, `<|endoftext|>`, `<think>`;
  - for `gemma4:e4b`: `<|turn>`, `<turn|>`, `<|channel>`, `<eos>`.
- **[F]** No task in `tasks/` contains any of them today. A grep on the families `<|…|>`, `<|turn>`,
  `<turn|>` and `<start_of_turn>`/`<end_of_turn>` finds nothing. Current results are therefore not affected.
- **[F]** The risk is asymmetric between models: each model derails only on the markers of its own template.
  This was measured on 2026-12-16 with the same extraction task (4 WARN lines). The task was sent directly to
  `/api/chat`, with no neutralization, at seed 1000 and T=0.2:

  | | Log with Qwen markers | Same log with Gemma markers (`<|turn>`, `<turn|>`) |
  |---|---|---|
  | `qwen3:14b` | **0/4** (`NONE`) | 4/4 |
  | `gemma4:e4b-it-q4_K_M` | 4/4 | **0/4** ("Hi there") |

  Script and inputs: `docs/findings/2026-12-16-chat-template-markers/` in `koydas/mac-llm-stack`.
- **[I]** A fixture holding one model's markers would therefore show a lever-M gap that really comes from the
  corpus. That is what happened in the mac-llm-stack benchmark: there, Gemma looked more robust than qwen3 on
  that log.
- **Proposal:**
  - Add an information line to `bin/check-oracle.mjs`: the fixture files shown to the model that contain a
    chat-template marker.
  - Do not neutralize anything in `model.mjs`. The bench must send what ADL sends. Neutralizing is a decision
    for ADL (its context builder), not for the bench.

## Expected gain, once point 1 is settled

- **[F]** On the mac-llm-stack tasks (prompts of 5k to 14k tokens, 32k context, Ollama 0.40.16, M5 Pro):

  | | `qwen3:14b` | `gemma4:e4b` (MLX) |
  |---|---|---|
  | Generation | 23 to 27 tok/s | 58 to 90 tok/s |
  | Prompt reading | 370 to 540 tok/s | 980 to 1,070 tok/s |
  | Memory loaded | 11 GB | 12 GB |

- **[F]** The GGUF build is faster still: 74 to 104 tok/s, and over 2,000 tok/s of prompt reading (point 1 (b)).
  It also honours the seed.
- **[I]** At these speeds, a series would cost about 3 to 4 times less wall time than with `qwen3:14b`. That would
  make k > 3 affordable, which ADR-0005 needs to tighten its thresholds.
- **[I]** None of this tells us whether Gemma resolves more tasks. That is exactly the question a lever-M series
  would answer.

## Order

1. ~~Run (b)~~: done on 2026-12-16. The GGUF tag runs on `llamacpp` and honours the seed.
2. ~~Make (a) and point 2 permanent~~: both done on 2026-12-16 (`bin/check-seed.mjs`, record version 8). Left open:
   a warm-up call before a series, for the first-call-after-load effect of point 1a.
3. ~~Run a first lever-M series~~: done on 2026-12-16 as `s08a`
   (`results/s08a-model-gemma4-e4b-gguf/`, see its ANALYSIS.md).
   - Gemma resolved 7/30 runs, against 10/30 for `s06a`. That gap is within noise and outside the calibration.
   - The series took 19 min, against 73 min for `s06a`.
   - Its main failure mode is JavaScript that does not parse, written inside the JSON answers.
4. Point 3 can come at any time; it changes no current result.
