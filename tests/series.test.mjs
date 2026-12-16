import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { compare } from '../src/compare.mjs';
import { restore } from '../src/resume.mjs';

async function published(prefix) {
  const [file] = await Array.fromAsync(fs.glob('results/' + prefix + '*/*/summary.json'));
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

test('paired screen separates scored rates from all-run gains', async () => {
  const a = await published('s06b');
  const b = await published('s06a');
  const report = compare(a, b);
  assert.match(report, /10.34% → 33.33%/);
  assert.match(report, /3\/30 → 10\/30/);
  assert.match(report, /B ahead \(paired, T=3/);
  assert.match(compare(b, a), /A ahead/);
  a.meta.config.seed++;
  assert.match(compare(a, b), /Descriptive only/);
  a.meta.dataset_sha256 = 'changed';
  assert.throws(() => compare(a, b), /datasets/);
});

test('unpaired screen includes threshold equality and rejects mismatched settings', async () => {
  const a = await published('s05c');
  const b = await published('s04a');
  assert.match(compare(a, b), /B ahead \(unpaired, T=4/);
  b.meta.config.temperature++;
  assert.throws(() => compare(a, b), /runtime/);
});

test('resume keeps the original record and only calls the missing seed', async () => {
  const out = await fs.mkdtemp(path.join(os.tmpdir(), 'bench-resume-'));
  // Interrupt at the second request. No socket or real model is used.
  const stub = path.join(out, 'stub.mjs');
  await fs.writeFile(stub, `
    import http from 'node:http';
    import { EventEmitter } from 'node:events';
    let calls = 0;
    http.request = () => {
      if (++calls > 1) process.exit(42);
      const req = new EventEmitter();
      req.end = () => req.emit('error', new Error('scripted error'));
      return req;
    };
  `);
  const config = JSON.parse(await fs.readFile('configs/s01-all-on-qwen3-14b.json', 'utf8'));
  config.levers.V = 0;
  const file = path.join(out, 'config.json');
  await fs.writeFile(file, JSON.stringify(config));
  const run = (...args) => spawnSync(process.execPath, ['--import', stub, 'bin/series.mjs',
    '--config', file, '--out', out, '--task', 'T01-token-audit-include-cache', '--k', '2', ...args], { encoding: 'utf8' });
  const first = run();
  assert.equal(first.status, 42, first.stderr);
  const dir = first.stdout.match(/Series directory: (.+)/)[1];
  const read = name => fs.readFile(path.join(dir, name), 'utf8');
  const original = await read('runs.jsonl');
  const { plan } = JSON.parse(await read('plan.json'));
  assert.throws(() => restore(plan, { ...plan, k: 3 }, original), /plan changed/);
  assert.throws(() => restore(plan, plan, original + original), /Duplicate/);
  assert.throws(() => restore(plan, plan, original + '{'), /Incomplete/);
  const second = run('--resume', dir);
  assert.equal(second.status, 0, second.stderr);
  const raw = await read('runs.jsonl');
  assert.ok(raw.startsWith(original));
  assert.deepEqual(raw.trim().split('\n').map(line => JSON.parse(line).config.seed), [1000, 1001]);
  assert.equal(JSON.parse(await read('summary.json')).summary.n_runs, 2);
  assert.equal(run('--resume', dir).status, 0);
  assert.equal(await read('runs.jsonl'), raw);
});
