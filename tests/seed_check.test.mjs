// The determinism check of a runtime/model pair (docs/proposals/gemma4-e4b-as-lever-m.md, point 1a), with a scripted
// model: no endpoint, the real ADL modules and a real task.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { judgeSeed, checkSeed, CHECK_MAX_TOKENS } from '../src/seed_check.mjs';
import { firstPrompt } from '../src/runner.mjs';
import { loadTask, TASKS_DIR } from '../src/tasks.mjs';

const task = await loadTask(path.join(TASKS_DIR, 'T03-anthropic-prompt-caching'));
const config = { series: 't', runtime: 'test', levers: { C: 1, S: 1, V: 2 }, model: { base_url: 'http://x', model: 'scripted' }, seed: 1000, temperature: 0.7, max_tokens: 8192 };

test('judgeSeed: three identical answers at the seed and another at seed+1 honour the seed', () => {
  assert.deepEqual(judgeSeed(['a', 'a', 'a', 'b']), { honoured: true, distinct_at_seed: 1, other_seed_differs: true, reason: null });
});

test('judgeSeed: answers that move at the same seed do not honour it (MLX gemma4:e4b, 2026-12-16)', () => {
  const j = judgeSeed(['a', 'b', 'b', 'c']);
  assert.equal(j.honoured, false);
  assert.equal(j.distinct_at_seed, 2);
  assert.match(j.reason, /2 distinct answers out of 3 at the same seed/);
});

test('judgeSeed: the same answer at another seed means the seed is not used', () => {
  const j = judgeSeed(['a', 'a', 'a', 'a']);
  assert.equal(j.honoured, false);
  assert.equal(j.other_seed_differs, false);
  assert.match(j.reason, /another seed gives the same answer/);
});

test('judgeSeed: empty answers prove nothing', () => {
  assert.equal(judgeSeed(['', '', '', 'b']).honoured, false);
  assert.match(judgeSeed(['', '', '', 'b']).reason, /empty/);
});

test('checkSeed sends the first prompt of a run: seed 3 times, then seed+1, short and with the series format', async () => {
  const calls = [];
  const chatImpl = async (model, call) => { calls.push({ model, call }); return { content: calls.length === 4 ? 'other' : 'same', usage: {} }; };
  const r = await checkSeed(config, task, { chatImpl });
  assert.equal(r.honoured, true);
  assert.deepEqual(calls.map((c) => c.call.seed), [1000, 1000, 1000, 1001]);
  const expected = await firstPrompt(config, task);
  for (const { model, call } of calls) {
    assert.equal(model, config.model);
    assert.deepEqual(call.messages, expected.messages);
    assert.equal(call.messages.length, 2);
    assert.equal(call.temperature, 0.7);
    assert.equal(call.max_tokens, CHECK_MAX_TOKENS);
    assert.equal(call.json, true);
  }
});

test('checkSeed: a model error is a failed check, not a crash', async () => {
  const r = await checkSeed(config, task, { chatImpl: async () => { throw new Error('model HTTP 500'); } });
  assert.equal(r.honoured, false);
  assert.match(r.reason, /model HTTP 500/);
});
