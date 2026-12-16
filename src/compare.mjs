import { isDeepStrictEqual as equal } from 'node:util';

// ADR-0005 measured this corpus and runtime. Counts in published summaries are rounded rates.
const corpus = 'cec2c64546c8e33b15da3a553a2b79d265f0e2096bb97569cd9db78f11c52c2e';

function counts({ k, n_tasks, n_runs, per_task_resolution, resolution_rate, error_rate }) {
  const entries = Object.entries(per_task_resolution);
  if (!Number.isSafeInteger(k) || k < 1 || !entries.length || entries.length !== n_tasks || n_runs !== k * n_tasks)
    throw new Error('Incomplete series');
  function count(rate, n) {
    const value = Math.round(rate * n);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1 || Math.abs(rate - value / n) > 0.000051 || n >= 10000)
      throw new Error('Cannot recover exact counts from rounded rates');
    return value;
  }
  const tasks = Object.fromEntries(entries.map(([id, rate]) => [id, count(rate, k)]));
  const total = Object.values(tasks).reduce((a, b) => a + b, 0);
  const scored = n_runs - count(error_rate, n_runs);
  if (total !== (scored ? count(resolution_rate, scored) : 0)) throw new Error('Inconsistent totals');
  return { tasks, total, scored };
}

export function compare(a, b) {
  const left = counts(a.summary);
  const right = counts(b.summary);
  const { k, n_runs } = a.summary;
  const ids = Object.keys(left.tasks).sort();
  if (!a.meta.dataset_sha256 || a.meta.dataset_sha256 !== b.meta.dataset_sha256 ||
      !equal(ids, Object.keys(right.tasks).sort()) || k !== b.summary.k)
    throw new Error('Different datasets or k');
  const { levers: x, seed, ...config } = a.meta.config;
  const { levers: y, seed: otherSeed, ...other } = b.meta.config;
  if (!equal(config, other) || !equal(a.meta.adl, b.meta.adl)) throw new Error('Different runtime, model, host pins or ADL');
  const delta = right.total - left.total;
  const rows = ids.map(id => [id, left.tasks[id], right.tasks[id], right.tasks[id] - left.tasks[id]]);
  const paired = x.C === y.C && x.S === y.S && seed === otherSeed && [x.V, y.V].sort().join() === '0,2';
  const unpaired = x.C !== y.C || x.S !== y.S;
  const calibrated = k === 3 && a.meta.dataset_sha256 === corpus && config.runtime === 'ollama' &&
    config.model.model === 'qwen3:14b' && config.model.reasoning_effort === 'none' &&
    config.temperature === 0.7 && config.max_tokens === 8192 && config.answer_format === 'json' &&
    config.response_format === 'json_object' && config.host?.power_mode === 'high-performance' &&
    config.host.power_source === 'AC Power' && a.meta.adl?.dirty === false &&
    a.meta.adl.sha === 'b3ca40262c4d64ce305053fe9b89662aec6b2081';
  const threshold = paired ? 3 : unpaired ? 4 : null;
  const support = rows.filter(row => row[3] * delta > 0).length;
  let verdict = 'Descriptive only (outside ADR-0005 calibration or contrast)';
  if (calibrated && threshold) {
    const result = Math.abs(delta) >= threshold && support >= 2 ? (delta > 0 ? 'B ahead' : 'A ahead') : 'Inconclusive';
    verdict = result + ' (' + (paired ? 'paired' : 'unpaired') + ', T=' + threshold + ', supporting tasks=' + support + ')';
  }
  const signed = n => n > 0 ? '+' + n : String(n);
  const rate = s => s.scored ? (100 * s.total / s.scored).toFixed(2) + '%' : 'n/a';
  const gap = left.scored && right.scored ? signed((100 * (right.total / right.scored - left.total / left.scored)).toFixed(2)) + ' pp' : 'n/a';
  return [
    'A: ' + a.meta.run_id, 'B: ' + b.meta.run_id,
    'Resolution (errors excluded): ' + rate(left) + ' → ' + rate(right) + ' (' + gap + ')',
    'Resolved (all runs): ' + left.total + '/' + n_runs + ' → ' + right.total + '/' + n_runs +
      ' (B − A: ' + signed(delta) + ', ' + signed((100 * delta / n_runs).toFixed(2)) + ' pp)',
    'ADR-0005: ' + verdict, '', '| Task | A | B | Δ |', '|---|---:|---:|---:|',
    ...rows.map(([id, l, r, d]) => '| ' + [id, l, r, signed(d)].join(' | ') + ' |'),
  ].join('\n');
}
