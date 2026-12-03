// Deriving V levels from a recorded run: scripted model, real ADL modules, real task.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { runOne } from '../src/runner.mjs';
import { deriveRun, sameVerdict } from '../src/derive.mjs';
import { loadTask, TASKS_DIR } from '../src/tasks.mjs';

const TASK = path.join(TASKS_DIR, 'T03-anthropic-prompt-caching');
const task = await loadTask(TASK);
const reference = JSON.parse(await fs.readFile(path.join(TASK, 'reference.json'), 'utf8')).changes;
const fixtureFile = await fs.readFile(path.join(task.fixtureDir, 'src/lib/anthropic_client.mjs'), 'utf8');
const answer = (changes) => JSON.stringify({ summary: 's', changes: changes.map((c) => ({ target_path: c.targetPath, file_content: c.content })) });
const protectedPath = answer([{ targetPath: 'package.json', content: '{}' }]);
const broken = answer([{ targetPath: 'src/lib/anthropic_client.mjs', content: fixtureFile.replace('    temperature,\n', '    temperature: 1,\n') }]);

const record = async (...replies) => {
  let n = 0;
  const chatImpl = async () => ({ content: replies[n++], finish_reason: 'stop', usage: { input: 10, output: 5 }, duration_ms: 1 });
  return runOne({ runtime: 'test', levers: { C: 1, S: 1, V: 2 }, model: { base_url: 'http://x', model: 'scripted' }, seed: 1, temperature: 0, max_tokens: 100 }, task, { chatImpl, hostImpl: () => null });
};

test('V0 grades the first answer, V1 the first the guards accept, V2 is the recorded run', async () => {
  const r = await record(protectedPath, broken, answer(reference));
  const [v0, v1, v2] = await Promise.all([0, 1, 2].map((V) => deriveRun(r, task, V)));
  assert.equal(v0.outcome, 'FAIL');
  assert.equal(v0.metrics.attempts, 1);
  assert.deepEqual(v0.patch_paths, ['package.json']);
  assert.equal(v1.failure, 'EXISTING_TESTS_FAILED');
  assert.equal(v1.metrics.attempts, 2);
  assert.equal(v2.outcome, 'PASS');
  assert.ok(sameVerdict(v2, r));
  assert.equal(sameVerdict(v1, r), false);
  // The calls a lower level would not have made are not counted.
  assert.deepEqual(v1.metrics.tokens, { input: 20, output: 10, unreported_calls: 0 });
  assert.deepEqual(v0.calls.map((c) => c.finish_reason), ['stop']);
});

test('a run whose three answers the guards reject submits nothing at V1', async () => {
  const r = await record(protectedPath, protectedPath, protectedPath);
  const v1 = await deriveRun(r, task, 1);
  assert.equal(v1.failure, 'NO_PATCH');
  assert.equal(v1.metrics.escalated, true);
});

test('a replay that would send another feedback turn than the recorded one is refused', async () => {
  const r = await record(protectedPath, answer(reference));
  const altered = { ...r, transcript: r.transcript.map((m, i) => (i === 1 ? { ...m, content: 'another message' } : m)) };
  await assert.rejects(deriveRun(altered, task, 2), /departs from the recorded run at answer 2/);
  await assert.rejects(deriveRun({ ...r, config: { ...r.config, levers: { C: 1, S: 1, V: 0 } } }, task, 1), /cannot be derived/);
  await assert.rejects(deriveRun({ ...r, fixture_sha256: 'x' }, task, 0), /task changed/);
});

test('a run that ended on a model error ends on it at every level that reaches the failed call', async () => {
  let n = 0;
  const chatImpl = async () => {
    n += 1;
    if (n === 2) throw new Error('model HTTP 500: token repeat limit');
    return { content: protectedPath, finish_reason: 'stop', usage: { input: 10, output: 5 }, duration_ms: 1 };
  };
  const r = await runOne({ runtime: 'test', levers: { C: 1, S: 1, V: 2 }, model: { base_url: 'http://x', model: 'scripted' }, seed: 1, temperature: 0, max_tokens: 100 }, task, { chatImpl, hostImpl: () => null });
  assert.equal(r.failure, 'MODEL_ERROR');
  const [v0, v1, v2] = await Promise.all([0, 1, 2].map((V) => deriveRun(r, task, V)));
  assert.ok(sameVerdict(v2, r));
  assert.equal(v2.model_error, r.model_error);
  assert.equal(v1.failure, 'MODEL_ERROR');
  assert.deepEqual(v0.patch_paths, ['package.json']);
  assert.equal(v0.model_error, null);
});
