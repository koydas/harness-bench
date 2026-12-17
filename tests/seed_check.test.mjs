// The determinism check of a runtime/model pair (docs/proposals/gemma4-e4b-as-lever-m.md, point 1a), with a scripted
// model: no endpoint, the real ADL modules and a real task.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { judgeSeed, checkSeed, checkMaxTokens, parseMaxTokens, seedOutcome, selectTask, usageOutcome, CHECK_MAX_TOKENS, REASONING_CHECK_MAX_TOKENS, EXIT_HONOURED, EXIT_NOT_HONOURED, EXIT_INCONCLUSIVE, EXIT_USAGE } from '../src/seed_check.mjs';
import { firstPrompt } from '../src/runner.mjs';
import { loadTask, TASKS_DIR } from '../src/tasks.mjs';

const task = await loadTask(path.join(TASKS_DIR, 'T03-anthropic-prompt-caching'));
const config = { series: 't', runtime: 'test', levers: { C: 1, S: 1, V: 2 }, model: { base_url: 'http://x', model: 'scripted' }, seed: 1000, temperature: 0.7, max_tokens: 8192 };

test('judgeSeed: three identical answers at the seed and another at seed+1 honour the seed', () => {
  assert.deepEqual(judgeSeed(['a', 'a', 'a', 'b']), { honoured: true, distinct_at_seed: 1, other_seed_differs: true, capped: false, empty: false, reason: null });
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

test('checkSeed: a model error stops the check without a crash, with the error and what came before it', async () => {
  let n = 0;
  const chatImpl = async () => { n += 1; if (n === 3) throw new Error('model HTTP 500'); return { content: 'same', finish_reason: 'stop', usage: {} }; };
  const r = await checkSeed(config, task, { chatImpl });
  assert.equal(r.honoured, false);
  assert.equal(r.capped, false);
  assert.equal(r.error, 'model HTTP 500');
  assert.match(r.reason, /model HTTP 500/);
  assert.deepEqual(r.texts, ['same', 'same']);
  assert.deepEqual(r.finish_reasons, ['stop', 'stop']);
  assert.equal(r.max_tokens, CHECK_MAX_TOKENS);
});

test('checkSeed: a completed check has no error', async () => {
  const r = await checkSeed(config, task, { chatImpl: async () => ({ content: 'same', usage: {} }) });
  assert.equal(r.error, null);
});

// Defect (s09a, 2026-12-16): gpt-oss:20b cannot switch reasoning off. At max_tokens 64 its reasoning used the whole
// budget, all 4 answers were empty (finish_reason length), and the verdict "an answer is empty" hid the cause.

test('judgeSeed: an empty answer cut at max_tokens names the cap, not the seed', () => {
  const j = judgeSeed(['', '', '', ''], ['length', 'length', 'length', 'length']);
  assert.equal(j.honoured, false);
  assert.equal(j.capped, true);
  assert.match(j.reason, /max_tokens/);
  assert.match(j.reason, /--max-tokens/);
});

test('judgeSeed: an empty answer that stopped on its own is not a cap problem', () => {
  const j = judgeSeed(['', 'a', 'a', 'b'], ['stop', 'stop', 'stop', 'stop']);
  assert.equal(j.capped, false);
  assert.match(j.reason, /empty/);
  assert.doesNotMatch(j.reason, /max_tokens/);
});

test('checkMaxTokens: short for a model without reasoning, long enough to get past reasoning otherwise', () => {
  assert.equal(checkMaxTokens(config), CHECK_MAX_TOKENS);
  assert.equal(checkMaxTokens({ ...config, model: { ...config.model, reasoning_effort: 'none' } }), CHECK_MAX_TOKENS);
  assert.equal(checkMaxTokens({ ...config, model: { ...config.model, reasoning_effort: 'low' } }), REASONING_CHECK_MAX_TOKENS);
  assert.ok(REASONING_CHECK_MAX_TOKENS >= 2048, 'measured on s09a: 512 left answers empty, 2048 gave text in 4 of 4');
});

test('checkSeed: a reasoning config gets the reasoning cap, an explicit maxTokens wins, finish reasons come back', async () => {
  const reasoning = { ...config, model: { ...config.model, reasoning_effort: 'low' } };
  const seen = [];
  const chatImpl = async (model, call) => { seen.push(call.max_tokens); return { content: seen.length === 4 ? 'other' : 'same', finish_reason: 'length', usage: {} }; };
  const r = await checkSeed(reasoning, task, { chatImpl });
  assert.equal(r.honoured, true);
  assert.equal(r.max_tokens, REASONING_CHECK_MAX_TOKENS);
  assert.deepEqual(r.finish_reasons, ['length', 'length', 'length', 'length']);
  assert.deepEqual(seen, Array(4).fill(REASONING_CHECK_MAX_TOKENS));
  seen.length = 0;
  await checkSeed(reasoning, task, { chatImpl, maxTokens: 300 });
  assert.deepEqual(seen, Array(4).fill(300));
});

test('checkSeed: reasoning that eats the whole cap is reported as a cap problem', async () => {
  const r = await checkSeed(config, task, { chatImpl: async () => ({ content: '', finish_reason: 'length', usage: {} }) });
  assert.equal(r.honoured, false);
  assert.equal(r.capped, true);
  assert.match(r.reason, /max_tokens 64/);
});

test('judgeSeed: one answer cut at the cap among answers with text is still capped', () => {
  const j = judgeSeed(['a', '', 'a', 'b'], ['stop', 'length', 'stop', 'stop'], 64);
  assert.equal(j.honoured, false);
  assert.equal(j.capped, true);
  assert.match(j.reason, /max_tokens 64/);
});

test('judgeSeed: an empty answer at the cap takes precedence over one the model ended itself', () => {
  const j = judgeSeed(['', '', 'a', 'b'], ['stop', 'length', 'stop', 'stop'], 64);
  assert.equal(j.capped, true);
  assert.match(j.reason, /--max-tokens/);
});

test('checkMaxTokens: an absent reasoning_effort counts as none, and none is matched without case', () => {
  const { reasoning_effort, ...noEffort } = { ...config.model };
  assert.equal(reasoning_effort, undefined);
  assert.equal(checkMaxTokens({ ...config, model: noEffort }), CHECK_MAX_TOKENS);
  assert.equal(checkMaxTokens({ ...config, model: { ...config.model, reasoning_effort: 'None' } }), CHECK_MAX_TOKENS);
  assert.equal(checkMaxTokens({ ...config, model: { ...config.model, reasoning_effort: 'NONE' } }), CHECK_MAX_TOKENS);
});

// Defect (PR #8 review): `--max-tokens=` (empty) fell back to the default instead of being refused, and Number() let
// 1e3, 0x10 and padded values through.
test('parseMaxTokens: absent gives the config default, digits are taken, anything else is refused', () => {
  const reasoning = { ...config, model: { ...config.model, reasoning_effort: 'low' } };
  assert.equal(parseMaxTokens(undefined, config), CHECK_MAX_TOKENS);
  assert.equal(parseMaxTokens(undefined, reasoning), REASONING_CHECK_MAX_TOKENS);
  assert.equal(parseMaxTokens('300', config), 300);
  for (const bad of ['', '0', '-5', '1.5', '1e3', '0x10', ' 64', '64 ', 'abc', '99999999999999999999']) {
    assert.throws(() => parseMaxTokens(bad, config), /--max-tokens must be a positive integer/, JSON.stringify(bad));
  }
});

// Defect (PR #8 review): the CLI printed "seed NOT honoured" and exited 1, the signal to refuse a pair, for a check
// whose answers were cut at the cap or that hit a model error: no verdict was reached.
test('seedOutcome: 0 honoured, 1 not honoured, 2 inconclusive (capped, model error or empty answer), 3 usage', async () => {
  assert.deepEqual(seedOutcome(judgeSeed(['a', 'a', 'a', 'b'])), { exitCode: EXIT_HONOURED, message: 'seed honoured: 1 text at the seed, another at seed+1' });
  assert.deepEqual([EXIT_HONOURED, EXIT_NOT_HONOURED, EXIT_INCONCLUSIVE, EXIT_USAGE], [0, 1, 2, 3]);

  const moved = seedOutcome(judgeSeed(['a', 'b', 'b', 'c']));
  assert.equal(moved.exitCode, EXIT_NOT_HONOURED);
  assert.match(moved.message, /^seed NOT honoured: 2 distinct answers/);

  const capped = seedOutcome(await checkSeed(config, task, { chatImpl: async () => ({ content: '', finish_reason: 'length', usage: {} }) }));
  assert.equal(capped.exitCode, EXIT_INCONCLUSIVE);
  assert.match(capped.message, /^check inconclusive \(capped\): .*max_tokens 64/);
  assert.doesNotMatch(capped.message, /NOT honoured/);

  const failed = seedOutcome(await checkSeed(config, task, { chatImpl: async () => { throw new Error('model HTTP 500'); } }));
  assert.equal(failed.exitCode, EXIT_INCONCLUSIVE);
  assert.equal(failed.message, 'check inconclusive (model error): model HTTP 500');
});

// Defect (PR #8 review): an empty answer the model ended itself (finish_reason stop or none) printed "seed NOT
// honoured" and exited 1, the signal to refuse a pair, although nothing was compared.
test('seedOutcome: an empty answer the model ended itself is inconclusive, not a failed seed', async () => {
  for (const finish of ['stop', null]) {
    const j = judgeSeed(['', 'a', 'a', 'b'], [finish, 'stop', 'stop', 'stop'], 64);
    assert.equal(j.empty, true);
    assert.equal(j.capped, false);
    const o = seedOutcome(j);
    assert.equal(o.exitCode, EXIT_INCONCLUSIVE, String(finish));
    assert.equal(o.message, 'check inconclusive (empty answer): an answer is empty: nothing to compare');
  }
  const viaCheck = seedOutcome(await checkSeed(config, task, { chatImpl: async () => ({ content: '', finish_reason: 'stop', usage: {} }) }));
  assert.equal(viaCheck.exitCode, EXIT_INCONCLUSIVE);
  assert.doesNotMatch(viaCheck.message, /NOT honoured/);
});

test('seedOutcome: an empty answer at the cap still reads as capped when another empty answer stopped itself', () => {
  const o = seedOutcome(judgeSeed(['', '', 'a', 'b'], ['stop', 'length', 'stop', 'stop'], 64));
  assert.equal(o.exitCode, EXIT_INCONCLUSIVE);
  assert.match(o.message, /^check inconclusive \(capped\): .*--max-tokens/);
});

// Defect (PR #8 review): a missing --config, an unknown --task or an invalid --max-tokens threw uncaught, so Node
// exited 1 with a stack trace, the code that means "seed not honoured".
test('usageOutcome: a usage or config error exits 3 with one line, never a seed verdict', () => {
  const o = usageOutcome(new Error('--config is required'));
  assert.deepEqual(o, { exitCode: EXIT_USAGE, message: 'check-seed: --config is required' });
  assert.notEqual(EXIT_USAGE, EXIT_NOT_HONOURED);
  assert.notEqual(EXIT_USAGE, EXIT_INCONCLUSIVE);
  assert.doesNotMatch(o.message, /\n/);
});

test('selectTask: the first task by default, the named one with --task, an unknown or empty id refused', () => {
  const tasks = [{ id: 'T01' }, { id: 'T02' }];
  assert.equal(selectTask(tasks, undefined).id, 'T01');
  assert.equal(selectTask(tasks, 'T02').id, 'T02');
  assert.throws(() => selectTask(tasks, 'NOPE'), /^Error: no task "NOPE"$/);
  assert.throws(() => selectTask(tasks, ''), /no task ""/);
  assert.throws(() => selectTask([], undefined), /no task found/);
});

test('checkSeed sends a prompt built beforehand as is (the CLI builds it inside its usage-error guard)', async () => {
  const prompt = { messages: [{ role: 'user', content: 'prebuilt' }], json: false };
  const calls = [];
  const r = await checkSeed(config, { id: 'not-a-loaded-task' }, { prompt, chatImpl: async (_m, call) => { calls.push(call); return { content: calls.length === 4 ? 'other' : 'same', finish_reason: 'stop' }; } });
  assert.equal(r.honoured, true);
  assert.equal(calls.length, 4);
  for (const call of calls) {
    assert.deepEqual(call.messages, prompt.messages);
    assert.equal(call.json, false);
  }
});
