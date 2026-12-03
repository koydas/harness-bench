// M: one OpenAI-compatible chat call (ADR-0001, point 2). The same code path for every configuration, so the endpoint
// is the only thing that changes when M changes. No retry on a bad answer and no fallback to another model: a series
// must be served by one model only.
//
// The request goes through node:http, not `fetch`: Node's `fetch` drops a response whose headers take more than 300 s
// (UND_ERR_HEADERS_TIMEOUT), whatever the abort signal says. At about 26 output tokens/s, an answer that runs to
// max_tokens 8192 takes longer than that, so it was recorded as `fetch failed` instead of `finish_reason: length`
// (s05, ADR-0002 amendment of 2026-12-02).

import http from 'node:http';
import https from 'node:https';

export const DEFAULT_TIMEOUT_MS = 600_000;

/**
 * @param {{ base_url: string, model: string, api_key?: string, reasoning_effort?: string }} m
 * @param {{ messages: {role: string, content: string}[], seed: number, temperature: number, max_tokens: number, json?: boolean }} call
 * @returns {Promise<{ content: string, finish_reason: string|null, usage: { input: number|null, output: number|null }, duration_ms: number }>}
 */
export async function chat(m, { messages, seed, temperature, max_tokens, json = true }, { fetchImpl = post, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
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

/** The part of `fetch` that `chat` uses, over node:http: one timeout, the one given. */
export function post(url, { method, headers, body, signal }) {
  const u = new URL(url);
  const lib = u.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(u, { method, headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, signal }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve({ ok: res.statusCode >= 200 && res.statusCode < 300, status: res.statusCode, text: async () => text });
      });
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body);
  });
}
