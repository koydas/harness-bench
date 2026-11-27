# Proposal for autonomous-dev-loop — not applied

This is the documentation half of the `feat/local-provider` branch of autonomous-dev-loop (worktree
`~/dev/autonomous-dev-loop-local-provider`). The constraint of the programme is that no existing `docs/` is modified
without showing the diff first, so it lives here until it is approved. Applying it means:

1. creating `docs/adr/0066-opt-in-local-provider.md` with the ADR below;
2. adding one row to `docs/adr/README.md` (diff at the end);
3. adding a changelog fragment `changes/<issue>-local-provider.md` — the fragment name needs an issue number
   (`FRAGMENT_NAME` in `scripts/lib/changelog_fragments.mjs`), and there is no issue yet.

---

# ADR-0066: An opt-in local provider, never a fallback

- **Date:** 2026-11-27
- **Status:** Proposed

## Context

The providers are Groq and Anthropic ([ADR-0002](./0002-ai-provider-groq.md), [ADR-0032](./0032-primary-provider-with-fallback.md)), each the other's fallback. A research bench (`koydas/harness-bench`) compares this pipeline's guards and context across models, including small models served on a developer machine through an OpenAI-compatible server (Ollama, mlx-lm, llama.cpp). Today the only way to reach such a server is to point `GROQ_API_URL` at it, which mislabels every `llm_call` span as `groq`, budgets the auto-fix stage on Groq's 32,768 fallback window and Groq's 8K-TPM input caps, and sends no `seed`.

Two properties make a local model different from the cloud providers:

- **A fallback would falsify the record.** A local run that silently falls back to Groq or Anthropic is published under the local model's name ([ADR-0040](./0040-run-journal-and-public-run-record.md)). The live evals already pin the primary for that reason (`fallback: false`, ADR-0032 amendment).
- **Its context window is a server setting** (`num_ctx`, `--max-kv-size`), not a property of a model name that `MODEL_CONTEXT_WINDOW` could list.

## Decision

1. **`local` is a third provider outside `PROVIDERS`.** `PROVIDERS` stays `['groq', 'anthropic']`: key-based detection, the per-stage resolution, the workflow inputs (`workflow_gates.test.mjs`) and every message are unchanged. `LOCAL_PROVIDER = 'local'` is handled before them.
2. **Opt-in only, and loud.** It is selected only by `AI_PROVIDER=local` or `AI_PROVIDER_<STAGE>=local`, and only with `LOCAL_API_URL` set; without the URL, resolution throws instead of yielding to a provider that has a key (the one exception to "a bad value never fails the job": a silent swap would publish a cloud answer as a local one).
3. **No fallback in either direction.** `detectFallbackProvider` returns `null` for a local primary and `callLLM` fails with the local error only; `local` is never another provider's fallback.
4. **Its own client.** `scripts/lib/local_client.mjs`: OpenAI-compatible chat completions, JSON mode, optional `Authorization` (`LOCAL_API_KEY`), `reasoning_effort` forwarded as is (`none` switches Qwen3 thinking off on Ollama), `seed` from `LOCAL_SEED`, retries on connection errors, 429 and 5xx (a model being loaded), usage read in the OpenAI shape.
5. **Its own configuration.** Model: `LOCAL_MODEL` over `local_<stage>` over `local_model` in `config/models.yaml`, no default. Temperature: `LOCAL_TEMPERATURE` over `local_<stage>_temperature` over `<stage>_temperature`. Output cap `local_<stage>_max_tokens` (default 4096). No input budget unless `local_<stage>_max_input_tokens` is set. The auto-fix budget uses the configured window (`LOCAL_CONTEXT_WINDOW`, `local_context_window`, default 32,768) through `fitAutofixBudget({ localContextWindow })`.
6. **Admission (ADR-0054) is unchanged.** A local model writes through the same stages, so through the same preventive guard, and every call is an `llm_call` span with `gen_ai.system = local`: both invariants hold, as they do for Groq and Anthropic.

## Alternatives Considered

- **`GROQ_API_URL` pointing at the local server.** Works today with no code, and the bench used it as a fallback plan. Rejected as the supported path: wrong `gen_ai.system`, wrong window, Groq budgets, no seed.
- **Add `local` to `PROVIDERS`.** Gives it the fallback logic for free, which is exactly what must not happen, and changes the workflow inputs. Rejected.
- **A generic `openai` provider with a configurable URL.** Broader, but a hosted OpenAI-compatible service would deserve the fallback and key rules of a cloud provider. Deferred; `local` says what it is for.

## Consequences

- ✅ The default path is unchanged: `PROVIDERS`, detection, fallback and messages are as before (`local_provider.test.mjs` pins it; the full suite passes as on `main`).
- ✅ Local runs are labelled, seeded and budgeted on their real window.
- ⚠️ A local run that fails has no fallback, by design: a down server fails the job.
- ⚠️ `LOCAL_SEED` is only as reproducible as the server: Ollama honours it, others may not.
- ⚠️ No workflow exposes `local`: a GitHub-hosted runner has no local server. It is for local runs and benches.

**Related:** [ADR-0032](./0032-primary-provider-with-fallback.md), [ADR-0040](./0040-run-journal-and-public-run-record.md), [ADR-0054](./0054-provider-admission-invariants.md).

---

## Diff for `docs/adr/README.md` (to apply with the ADR)

```diff
 - [ADR-0065: …](./0065-adversarial-protocol-by-coverage.md)
+- [ADR-0066: An opt-in local provider, never a fallback](./0066-opt-in-local-provider.md)
```

(The exact line above the new row is whatever the index's last row is at merge time.)
