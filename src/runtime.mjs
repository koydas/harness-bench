// The inference engine behind a runtime, recorded in every run and pinnable per series, like the host (ADR-0002
// amendment of 2026-12-16). `runtime: "ollama"` alone hides it: on Apple Silicon, Ollama 0.40.16 serves the bare
// `gemma4:e4b` tag on its `mlx` runner, which ignores the seed, and `gemma4:e4b-it-q4_K_M` on `llamacpp`, which
// honours it (docs/proposals/gemma4-e4b-as-lever-m.md). An update can move a model from one runner to another with
// no change in the config.

/** Pure: the series model's entry in Ollama's /api/ps answer, or null when it is not loaded. */
export function parseLoaded(ps, model) {
  const entry = (Array.isArray(ps?.models) ? ps.models : []).find((m) => m?.name === model || m?.model === model);
  if (!entry) return null;
  const int = (v) => (Number.isInteger(v) ? v : null);
  return { runner: typeof entry.runner === 'string' ? entry.runner : null, context_length: int(entry.context_length), size_vram: int(entry.size_vram) };
}

/** Ollama's server root from an OpenAI-compatible base_url: `http://host:11434/v1` → `http://host:11434`. */
const serverRoot = (baseUrl) => baseUrl.replace(/\/+$/, '').replace(/\/v1$/, '');

/**
 * The loaded model's runner, context and VRAM for an `ollama` runtime; null for any other runtime, when the model is
 * not loaded (before the first call of a series) or when the server cannot be read. Never throws.
 */
export async function readRuntime(config, { fetchImpl = fetch, timeoutMs = 5000 } = {}) {
  if (config?.runtime !== 'ollama' || !config.model?.base_url) return null;
  try {
    const res = await fetchImpl(`${serverRoot(config.model.base_url)}/api/ps`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    return parseLoaded(await res.json(), config.model.model);
  } catch {
    return null;
  }
}

/** Throws when the series pins a runner the loaded model is not on, or one that cannot be read. */
export function assertRunner(pinned, state, when) {
  if (pinned == null) return;
  const seen = state?.runner ?? null;
  if (seen !== pinned) throw new Error(`runner is "${seen ?? 'unknown'}" ${when}, the series pins "${pinned}"`);
}
