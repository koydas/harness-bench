import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLoaded, readRuntime, assertRunner } from '../src/runtime.mjs';

// Shape of Ollama's /api/ps, as seen 2026-12-16 (Ollama 0.40.16).
const PS = {
  models: [
    { name: 'gemma4:e4b-it-q4_K_M', model: 'gemma4:e4b-it-q4_K_M', size: 561428559, size_vram: 561428559, context_length: 32768, runner: 'llamacpp', details: {} },
    { name: 'gemma4:e4b', model: 'gemma4:e4b', size: 9390821864, size_vram: 9390821864, context_length: 32768, runner: 'mlx', details: {} },
  ],
};

test('parseLoaded picks the series model out of /api/ps', () => {
  assert.deepEqual(parseLoaded(PS, 'gemma4:e4b-it-q4_K_M'), { runner: 'llamacpp', context_length: 32768, size_vram: 561428559 });
  assert.deepEqual(parseLoaded(PS, 'gemma4:e4b'), { runner: 'mlx', context_length: 32768, size_vram: 9390821864 });
});

test('parseLoaded: a model that is not loaded, or an answer without models, gives null', () => {
  assert.equal(parseLoaded(PS, 'qwen3:14b'), null);
  assert.equal(parseLoaded({}, 'qwen3:14b'), null);
  assert.equal(parseLoaded(null, 'qwen3:14b'), null);
});

test('parseLoaded: a loaded model with no runner field records runner null', () => {
  assert.deepEqual(parseLoaded({ models: [{ name: 'm', context_length: 8192 }] }, 'm'), { runner: null, context_length: 8192, size_vram: null });
});

test('readRuntime asks /api/ps at the server root of an Ollama /v1 base_url', async () => {
  const urls = [];
  const fetchImpl = async (url) => { urls.push(url); return { ok: true, json: async () => PS }; };
  const config = { runtime: 'ollama', model: { base_url: 'http://127.0.0.1:11434/v1/', model: 'gemma4:e4b-it-q4_K_M' } };
  assert.deepEqual(await readRuntime(config, { fetchImpl }), { runner: 'llamacpp', context_length: 32768, size_vram: 561428559 });
  assert.deepEqual(urls, ['http://127.0.0.1:11434/api/ps']);
});

test('readRuntime records nothing for another runtime and never calls it', async () => {
  const fetchImpl = async () => { throw new Error('must not be called'); };
  assert.equal(await readRuntime({ runtime: 'groq', model: { base_url: 'https://api.groq.com/openai/v1', model: 'x' } }, { fetchImpl }), null);
});

test('readRuntime never throws: an unreachable server or a bad answer gives null', async () => {
  const config = { runtime: 'ollama', model: { base_url: 'http://127.0.0.1:11434/v1', model: 'm' } };
  assert.equal(await readRuntime(config, { fetchImpl: async () => { throw new Error('ECONNREFUSED'); } }), null);
  assert.equal(await readRuntime(config, { fetchImpl: async () => ({ ok: false, json: async () => ({}) }) }), null);
});

test('assertRunner: a pinned runner must be the one observed; an unpinned one is only recorded', () => {
  assert.doesNotThrow(() => assertRunner(undefined, { runner: 'mlx' }, 'x'));
  assert.doesNotThrow(() => assertRunner('llamacpp', { runner: 'llamacpp' }, 'x'));
  assert.throws(() => assertRunner('llamacpp', { runner: 'mlx' }, 'after T01 seed=1000'), /runner is "mlx" after T01 seed=1000, the series pins "llamacpp"/);
  // A pinned runner that cannot be read is not verified: the series stops rather than record an unknown runner.
  assert.throws(() => assertRunner('llamacpp', null, 'x'), /runner is "unknown" x, the series pins "llamacpp"/);
});
