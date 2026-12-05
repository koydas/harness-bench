#!/usr/bin/env node
// A series: one configuration, every task (or --task), k runs each with seeds seed..seed+k-1.
//
//   node bin/series.mjs --config configs/s01-all-on.json [--task <id>] [--k 3] [--out results]
//
// Runs one at a time: a series is pinned to one runtime and one loaded model (ADR-0002), and concurrent requests
// would make wall time a measure of the queue.

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { BENCH_ROOT, loadAdl } from '../src/adl.mjs';
import { listTasks } from '../src/tasks.mjs';
import { runOne, validateConfig } from '../src/runner.mjs';
import { summarizeSeries } from '../src/metrics.mjs';
import { datasetDigest, toScorecardRun, formatScorecard } from '../src/scorecard.mjs';
import { readHost, assertHost } from '../src/host.mjs';
import { delimiterConflicts } from '../src/answer_format.mjs';

const { values } = parseArgs({ options: { config: { type: 'string' }, task: { type: 'string', multiple: true }, k: { type: 'string' }, out: { type: 'string', default: path.join(BENCH_ROOT, 'results') } } });
if (!values.config) throw new Error('--config is required');
const base = validateConfig(JSON.parse(await fs.readFile(values.config, 'utf8')));
const k = values.k ? Number(values.k) : base.k ?? 1;
const adl = await loadAdl();

let tasks = await listTasks();
if (values.task) tasks = tasks.filter((t) => values.task.includes(t.id));
if (!tasks.length) throw new Error('no task selected');
for (const t of tasks) {
  if ((await adl.digestTree(t.fixtureDir)) !== t.fixture.sha256) throw new Error(`${t.id}: fixture digest drift (run bin/pin-task.mjs)`);
  if ((await adl.digestTree(t.graderDir)) !== t.grader.sha256) throw new Error(`${t.id}: grader digest drift (run bin/pin-task.mjs)`);
}

if (base.answer_format === 'blocks') {
  const conflicts = (await Promise.all(tasks.map(delimiterConflicts))).flat();
  if (conflicts.length) throw new Error(`files hold a block delimiter line (ADR-0003): ${conflicts.join(', ')}`);
}

// The host is part of the series' conditions (ADR-0002 amendment): a pinned power mode or source is checked before
// the first run and after every run, and the series stops rather than mixing conditions.
const hostAtStart = readHost();
assertHost(base.host, hostAtStart, 'at the start');

const runId = `${base.series}-${new Date().toISOString().replace(/[:.]/g, '').slice(0, 15)}`;
const dir = path.join(values.out, base.series, runId);
await fs.mkdir(dir, { recursive: true });
const runsFile = path.join(dir, 'runs.jsonl');
const records = [];
for (const task of tasks) {
  for (let i = 0; i < k; i += 1) {
    const config = { ...base, seed: base.seed + i };
    const rec = await runOne(config, task);
    records.push(rec);
    await fs.appendFile(runsFile, `${JSON.stringify(rec)}\n`);
    try {
      assertHost(base.host, rec.host.end, `after ${task.id} seed=${config.seed}`);
    } catch (err) {
      console.error(`${err.message}: series stopped, ${records.length} runs kept in ${runsFile}`);
      process.exit(2);
    }
    console.log(`${task.id} seed=${config.seed} ${rec.outcome}${rec.failure ? ` ${rec.failure}` : ''} attempts=${rec.metrics.attempts} resends=${rec.metrics.resends} ${(rec.metrics.wall_ms / 1000).toFixed(1)}s`);
  }
}

const summary = summarizeSeries(records);
const meta = { run_id: runId, ts: new Date().toISOString(), series: base.series, runtime: base.runtime, config: records[0].config, adl: adl.revision, dataset_sha256: datasetDigest(tasks), host: { pinned: base.host ?? null, start: hostAtStart, end: readHost() } };
const run = toScorecardRun({ meta, summary });
await fs.writeFile(path.join(dir, 'summary.json'), `${JSON.stringify({ meta, summary, scorecard_run: run }, null, 2)}\n`);
await fs.writeFile(path.join(dir, 'SCORECARD.md'), formatScorecard(run, summary, tasks));
console.log(`\nresolution ${summary.resolution_rate} · consistency ${summary.consistency} → ${path.relative(BENCH_ROOT, dir)}/SCORECARD.md`);
