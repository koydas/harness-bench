// M: one OpenAI-compatible chat call (ADR-0001, point 2). The same code path for every configuration, so the endpoint
// is the only thing that changes when M changes. No retry on a bad answer and no fallback to another model: a series
// must be served by one model only.

export const DEFAULT_TIMEOUT_MS = 600_000;

/**
 * @param {{ base_url: string, model: string, api_key?: string, reasoning_effort?: string }} m
 * @param {{ messages: {role: string, content: string}[], seed: number, temperature: number, max_tokens: number, json?: boolean }} call
 * @returns {Promise<{ content: string, finish_reason: string|null, usage: { input: number|null, output: number|null }, duration_ms: number }>}
 */
export async function chat(m, { messages, seed, temperature, max_tokens, json = true }, { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  const payload = { model: m.model, messages, seed, temperature, max_tokens };
  if (json) payload.response_format = { type: 'json_object' };
  // Ollama's /v1 honours reasoning_effort "none" to switch Qwen3 thinking off; `think: false` is ignored there
  // (checked 2026-11-27, docs/inventory.md §2).
  if (m.reasoning_effort) payload.reasoning_effort = m.reasoning_effort;
  const apiKey = m.api_key_env ? process.env[m.api_key_env] : undefined;
  const start = Date.now();
  const res = await fetchImpl(`${m.base_url.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw Object.assign(new Error(`model HTTP ${res.status}: ${text.slice(0, 300)}`), { status: res.status });
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (err) {
    throw new Error('model returned non-JSON', { cause: err });
  }
  const content = raw?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('model response has no choices[0].message.content');
  const u = raw.usage ?? {};
  return {
    content,
    finish_reason: raw.choices[0].finish_reason ?? null,
    usage: { input: Number.isInteger(u.prompt_tokens) ? u.prompt_tokens : null, output: Number.isInteger(u.completion_tokens) ? u.completion_tokens : null },
    duration_ms: Date.now() - start,
  };
}
