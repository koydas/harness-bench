#!/usr/bin/env node
// V0 / V1 / V2 of a recorded series, with no model call (ADR-0004, Decision 2). Read-only.
//   node bin/derive-v.mjs <runs.jsonl> [--check <live runs.jsonl>]
//
// The level the series ran at must be reproduced in every run. --check compares a live series at a lower V with the
// level derived from the first one: same first answers, same verdicts. Exit 1 when either check fails.

import fs from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { loadAdl } from '../src/adl.mjs';
import { deriveRun, sameVerdict } from '../src/derive.mjs';
import { firstAnswer } from '../src/first_answers.mjs';
import { listTasks } from '../src/tasks.mjs';

const { values, positionals } = parseArgs({ allowPositionals: true, options: { check: { type: 'string' } } });
if (positionals.length !== 1) throw new Error('usage: node bin/derive-v.mjs <runs.jsonl> [--check <live runs.jsonl>]');
const read = async (f) => (await fs.readFile(f, 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
const key = (r) => `${r.task} seed=${r.config.seed}`;
// T04, T08, T09, T10: first answers damaged by JSON escaping (ADR-0003); every count is also given without them.
const ESCAPING = /^T(04|08|09|10)-/;

const adl = await loadAdl();
const tasks = new Map((await listTasks()).map((t) => [t.id, t]));
const records = await read(positionals[0]);
if (records.some((r) => r.adl.sha !== adl.revision.sha || r.adl.dirty || adl.revision.dirty)) throw new Error('the ADL checkout is not the one the series ran on');
const liveV = records[0].config.levers.V;
const levels = [0, 1, 2].filter((v) => v <= liveV);

const derived = new Map();
let mismatches = 0;
for (const r of records) {
  const row = {};
  for (const V of levels) row[V] = await deriveRun(r, tasks.get(r.task), V);
  derived.set(key(r), row);
  const ok = sameVerdict(row[liveV], r);
  if (!ok) mismatches += 1;
  console.log(`${key(r)}  ${levels.map((V) => `V${V} ${row[V].outcome}${row[V].failure ? ` ${row[V].failure}` : ''}`).join('  |  ')}${ok ? '' : `  << recorded ${r.outcome} ${r.failure ?? ''}`}`);
}
console.log(`\nresolved, C${records[0].config.levers.C} S${records[0].config.levers.S}:`);
const rows = [...derived.entries()];
for (const V of levels) {
  const resolved = rows.filter(([, row]) => row[V].outcome === 'PASS');
  const rest = rows.filter(([k]) => !ESCAPING.test(k));
  const accepted = rows.filter(([, row]) => row[V].patch_paths.length > 0);
  console.log(`  V${V}: ${resolved.length} of ${rows.length} · without T04 T08 T09 T10: ${rest.filter(([, row]) => row[V].outcome === 'PASS').length} of ${rest.length} · accepted but wrong ${accepted.filter(([, row]) => row[V].outcome !== 'PASS').length} of ${accepted.length} · escalated ${rows.filter(([, row]) => row[V].metrics.escalated).length}`);
}
console.log(`\nV${liveV} reproduced: ${records.length - mismatches} of ${records.length}`);

if (values.check) {
  const live = await read(values.check);
  const V = live[0].config.levers.V;
  if (!levels.includes(V)) throw new Error(`V${V} is not derived from this series`);
  for (const lever of ['C', 'S']) if (live[0].config.levers[lever] !== records[0].config.levers[lever]) throw new Error(`the live series has another ${lever}`);
  const bySeed = new Map(records.map((r) => [key(r), r]));
  const first = live.filter((l) => bySeed.has(key(l)) && firstAnswer(l) === firstAnswer(bySeed.get(key(l)))).length;
  const bad = live.filter((l) => !derived.has(key(l)) || !sameVerdict(derived.get(key(l))[V], l));
  for (const l of bad) console.log(`differs from the derived V${V}: ${key(l)} live ${l.outcome} ${l.failure ?? ''}`);
  console.log(`live V${V}: first answers identical ${first} of ${live.length} · same verdict ${live.length - bad.length} of ${live.length} (of ${records.length} recorded)`);
  if (bad.length || first !== live.length || live.length !== records.length) mismatches += 1;
}
process.exit(mismatches ? 1 : 0);
