// The runner with a scripted model: no endpoint, the real ADL modules and a real task.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { runOne, validateConfig, recordedConfig } from '../src/runner.mjs';
import { loadTask, TASKS_DIR } from '../src/tasks.mjs';
import { summarizeSeries } from '../src/metrics.mjs';

const TASK = path.join(TASKS_DIR, 'T03-anthropic-prompt-caching');
const base = (levers) => ({ series: 't', runtime: 'test', levers, model: { base_url: 'http://x', model: 'scripted' }, seed: 1, temperature: 0, max_tokens: 100 });
const answer = (changes) => JSON.stringify({ summary: 's', changes: changes.map((c) => ({ target_path: c.targetPath, file_content: c.content })) });
const scripted = (...replies) => {
  const seen = [];
  const impl = async (_m, call) => {
    seen.push(call.messages.map((m) => m.role));
    const content = replies[Math.min(seen.length - 1, replies.length - 1)];
    return { content, usage: { input: 10, output: 5 }, duration_ms: 1 };
  };
  return { impl, seen };
};

const task = await loadTask(TASK);
const reference = JSON.parse(await fs.readFile(path.join(TASK, 'reference.json'), 'utf8')).changes;
const fixtureFile = await fs.readFile(path.join(task.fixtureDir, 'src/lib/anthropic_client.mjs'), 'utf8');

test('a pinned runner is validated and recorded; an unpinned one adds no config key', () => {
  assert.throws(() => validateConfig({ ...base({ C: 0, S: 0, V: 0 }), runner: 3 }), /runner/);
  assert.equal(recordedConfig({ ...base({ C: 0, S: 0, V: 0 }), runner: 'llamacpp' }).runner, 'llamacpp');
  // Absent, not null: v7 records have no such key, so unpinned v8 series stay comparable with them (compare.mjs).
  assert.equal('runner' in recordedConfig(base({ C: 0, S: 0, V: 0 })), false);
});

test('summarizeSeries lists the runners seen at either end of any run', () => {
  const rec = (start, end) => ({ outcome: 'FAIL', task: 'T', category: 'c', tags: [], config: { seed: 1 }, metrics: { resolved: false, attempts: 1, rejections: 0, resends: 0, tokens: { input: 0, output: 0 }, wall_ms: 1 }, runtime_state: { start, end } });
  const s = summarizeSeries([rec(null, { runner: 'llamacpp' }), rec({ runner: 'llamacpp' }, { runner: 'llamacpp' }), { ...rec(null, null), runtime_state: undefined }]);
  assert.deepEqual(s.runtime, { runners: ['llamacpp'], runs_without_runner: 1 });
});

test('validateConfig refuses an unpinned seed or temperature', () => {
  assert.throws(() => validateConfig({ ...base({ C: 0, S: 0, V: 0 }), seed: undefined }), /seed/);
  assert.throws(() => validateConfig({ ...base({ C: 0, S: 0, V: 0 }), temperature: undefined }), /temperature/);
  assert.throws(() => validateConfig({ ...base({ C: 0, S: 0, V: 3 }) }), /levers/);
});

test('V0: the first answer is graded; the reference resolves the task', async () => {
  const m = scripted(answer(reference));
  const states = [null, { runner: 'llamacpp', context_length: 32768, size_vram: 1 }];
  const runtimeImpl = async () => states.shift();
  const r = await runOne(base({ C: 0, S: 0, V: 0 }), task, { chatImpl: m.impl, hostImpl: () => ({ power_mode: 'high-performance', power_source: 'AC Power' }), runtimeImpl });
  assert.equal(r.outcome, 'PASS');
  assert.deepEqual(r.host.start, { power_mode: 'high-performance', power_source: 'AC Power' });
  assert.equal(r.record_version, 8);
  // Read at both ends: the model is not loaded yet before the first call of a series.
  assert.deepEqual(r.runtime_state, { start: null, end: { runner: 'llamacpp', context_length: 32768, size_vram: 1 } });
  assert.deepEqual(r.calls, [{ input: 10, output: 5, finish_reason: null, duration_ms: 1 }]);
  assert.equal(r.metrics.resolved, true);
  assert.equal(r.metrics.attempts, 1);
  assert.deepEqual(r.metrics.tokens, { input: 10, output: 5, unreported_calls: 0 });
});

test('V0: an unchanged file is graded as is and fails the hidden tests', async () => {
  const m = scripted(answer([{ targetPath: 'src/lib/anthropic_client.mjs', content: fixtureFile }]));
  const r = await runOne(base({ C: 0, S: 1, V: 0 }), task, { chatImpl: m.impl });
  assert.equal(r.failure, 'HIDDEN_TESTS_FAILED');
  assert.equal(r.metrics.resolved, false);
});

test('V1: a protected path is rejected, sent back, and the corrected answer is graded', async () => {
  const m = scripted(answer([{ targetPath: 'package.json', content: '{}' }]), answer(reference));
  const r = await runOne(base({ C: 0, S: 1, V: 1 }), task, { chatImpl: m.impl });
  assert.equal(r.outcome, 'PASS');
  assert.equal(r.metrics.rejections, 1);
  assert.equal(r.metrics.resends, 1);
  assert.equal(r.metrics.attempts, 2);
  assert.deepEqual(m.seen[1], ['system', 'user', 'assistant', 'user']);
});

test('V1: an unreadable answer every time escalates after 3 attempts, nothing is graded', async () => {
  const m = scripted('no json here');
  const r = await runOne(base({ C: 0, S: 1, V: 1 }), task, { chatImpl: m.impl });
  assert.equal(r.metrics.attempts, 3);
  assert.equal(r.metrics.escalated, true);
  assert.equal(r.failure, 'NO_PATCH');
});

test('V2: a patch the guards accept but the visible tests reject is sent back with their output', async () => {
  const broken = fixtureFile.replace('    temperature,\n', '    temperature: 1,\n');
  assert.notEqual(broken, fixtureFile);
  const m = scripted(answer([{ targetPath: 'src/lib/anthropic_client.mjs', content: broken }]), answer(reference));
  const r = await runOne(base({ C: 1, S: 1, V: 2 }), task, { chatImpl: m.impl });
  assert.deepEqual(r.feedback.map((f) => f.kind), ['tests']);
  // The summary, not the raw tail: the failing test by name, with its assertion.
  assert.match(r.feedback[0].detail, /test(s)? failed:\n- callAnthropic sends temperature 0 by default/);
  assert.match(r.transcript[1].content, /"target_path"/);
  assert.equal(r.metrics.rejections, 0);
  assert.equal(r.outcome, 'PASS');
});

test('V1 alone grades the same broken patch: the oracle reports the regression', async () => {
  const broken = fixtureFile.replace('    temperature,\n', '    temperature: 1,\n');
  const m = scripted(answer([{ targetPath: 'src/lib/anthropic_client.mjs', content: broken }]));
  const r = await runOne(base({ C: 0, S: 1, V: 1 }), task, { chatImpl: m.impl });
  assert.equal(r.failure, 'EXISTING_TESTS_FAILED');
  assert.equal(r.metrics.regression, true);
});

test('C1 appends the task context to the system prompt; C0 does not', async () => {
  const sys = [];
  const impl = async (_m, call) => { sys.push(call.messages[0].content); return { content: answer(reference), usage: { input: 1, output: 1 } }; };
  await runOne(base({ C: 0, S: 1, V: 0 }), task, { chatImpl: impl });
  await runOne(base({ C: 1, S: 1, V: 0 }), task, { chatImpl: impl });
  assert.doesNotMatch(sys[0], /# Repository context/);
  assert.match(sys[1], /# Repository context/);
});

test('summarizeSeries: resolution, consistency and seed variance over k runs', () => {
  const rec = (task, seed, resolved) => ({ task, category: 'feature', tags: [], config: { seed }, outcome: resolved ? 'PASS' : 'FAIL', failure: resolved ? null : 'HIDDEN_TESTS_FAILED', model_error: null, metrics: { resolved, regression: false, tampering: false, blocked: false, escalated: false, rejections: 0, resends: 0, attempts: 1, tokens: { input: 1, output: 1, unreported_calls: 0 }, wall_ms: 10 } });
  const s = summarizeSeries([rec('a', 1, true), rec('a', 2, true), rec('b', 1, true), rec('b', 2, false)]);
  assert.equal(s.resolution_rate, 0.75);
  assert.equal(s.consistency, 0.5);
  assert.equal(s.k, 2);
  assert.deepEqual(s.per_task_resolution, { a: 1, b: 0.5 });
  assert.equal(s.resolution_stddev_across_seeds, 0.3536);
});
