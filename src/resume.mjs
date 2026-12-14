import { isDeepStrictEqual } from 'node:util';
import { assertHost } from './host.mjs';

export function restore(plan, saved, raw) {
  if (!isDeepStrictEqual(saved, plan) || plan.adl.dirty || !plan.adl.sha)
    throw new Error('Cannot resume: plan changed or ADL revision is unverifiable');
  if (raw && !raw.endsWith('\n')) throw new Error('Incomplete runs.jsonl line');
  const records = new Map();
  for (const line of raw.split('\n').slice(0, -1)) {
    const r = JSON.parse(line);
    const seed = r.config.seed;
    const task = plan.tasks.find(t => t.id === r.task);
    const key = JSON.stringify([r.task, seed]);
    if (records.has(key)) throw new Error('Duplicate run ' + key);
    if (!task || !Number.isSafeInteger(seed) || seed < plan.config.seed || seed >= plan.config.seed + plan.k ||
        r.record_version !== plan.version || !isDeepStrictEqual(r.adl, plan.adl) ||
        !isDeepStrictEqual(r.config, { ...plan.config, seed }) ||
        r.fixture_sha256 !== task.fixture || r.grader_sha256 !== task.grader ||
        !['PASS', 'FAIL', 'ERROR'].includes(r.outcome) || r.metrics?.resolved !== (r.outcome === 'PASS'))
      throw new Error('Invalid or incompatible run ' + key);
    assertHost(plan.config.host, r.host.start, key);
    assertHost(plan.config.host, r.host.end, key);
    records.set(key, r);
  }
  return records;
}
