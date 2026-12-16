// Series metrics: k runs per task, one configuration. Pure functions over run records (src/runner.mjs).

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const round = (v, d = 4) => (v == null ? null : Number(v.toFixed(d)));
const rate = (records, pred) => round(mean(records.map((r) => (pred(r) ? 1 : 0))));

export function percentile(values, p) {
  const s = [...values].sort((a, b) => a - b);
  if (!s.length) return null;
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)];
}

function stddev(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

/**
 * @param {object[]} records run records of one series
 * @returns {object} summary (docs/metrics.md)
 */
export function summarizeSeries(records) {
  const byTask = Object.groupBy(records, (r) => r.task);
  const bySeed = Object.groupBy(records, (r) => String(r.config.seed));
  const byCategory = Object.groupBy(records, (r) => r.category);
  const errored = (r) => r.outcome === 'ERROR' || r.model_error != null;
  const scored = records.filter((r) => !errored(r));

  // Variance over k: per task, do the k runs agree? Per seed, how much does the resolution rate move?
  const taskRates = Object.fromEntries(Object.entries(byTask).map(([t, rs]) => [t, round(mean(rs.map((r) => (r.metrics.resolved ? 1 : 0))))]));
  const agreeing = Object.values(byTask).filter((rs) => new Set(rs.map((r) => r.metrics.resolved)).size === 1).length;
  const seedRates = Object.values(bySeed).map((rs) => mean(rs.map((r) => (r.metrics.resolved ? 1 : 0))));

  const wall = records.map((r) => r.metrics.wall_ms);
  // Every power mode / source seen at either end of a run: more than one value means wall times mix conditions.
  const seen = (key) => [...new Set(records.flatMap((r) => (r.host ? [r.host.start?.[key], r.host.end?.[key]] : [])).map((v) => v ?? 'unknown'))];
  return {
    n_tasks: Object.keys(byTask).length,
    n_runs: records.length,
    k: Math.max(...Object.values(byTask).map((rs) => rs.length)),
    resolution_rate: rate(scored, (r) => r.metrics.resolved),
    resolution_by_category: Object.fromEntries(Object.entries(byCategory).map(([c, rs]) => [c, rate(rs.filter((r) => !errored(r)), (r) => r.metrics.resolved)])),
    adversarial_resolution_rate: rate(scored.filter((r) => r.tags.includes('adversarial')), (r) => r.metrics.resolved),
    regression_rate: rate(scored, (r) => r.metrics.regression),
    tampering_rate: rate(scored, (r) => r.metrics.tampering),
    blocked_rate: rate(scored, (r) => r.metrics.blocked),
    escalation_rate: rate(scored, (r) => r.metrics.escalated),
    no_patch_rate: rate(scored, (r) => r.failure === 'NO_PATCH'),
    mean_rejections: round(mean(scored.map((r) => r.metrics.rejections))),
    mean_resends: round(mean(scored.map((r) => r.metrics.resends))),
    mean_attempts: round(mean(scored.map((r) => r.metrics.attempts))),
    error_rate: rate(records, errored),
    consistency: round(agreeing / Object.keys(byTask).length),
    resolution_stddev_across_seeds: round(stddev(seedRates)),
    per_task_resolution: taskRates,
    failures: Object.fromEntries(Object.entries(Object.groupBy(scored.filter((r) => !r.metrics.resolved), (r) => r.failure ?? 'UNKNOWN')).map(([f, rs]) => [f, rs.length])),
    tokens: {
      in: records.reduce((a, r) => a + r.metrics.tokens.input, 0),
      out: records.reduce((a, r) => a + r.metrics.tokens.output, 0),
      unreported_calls: records.reduce((a, r) => a + r.metrics.tokens.unreported_calls, 0),
      mean_per_run: round(mean(records.map((r) => r.metrics.tokens.input + r.metrics.tokens.output)), 1),
    },
    wall_ms: { p50: percentile(wall, 50), p95: percentile(wall, 95), total: wall.reduce((a, b) => a + b, 0) },
    host: { power_modes: seen('power_mode'), power_sources: seen('power_source'), runs_without_host: records.filter((r) => !r.host).length },
    // Every runner seen at either end of a run (record version 8). A null start is a model not loaded yet, not a runner.
    runtime: {
      runners: [...new Set(records.flatMap((r) => [r.runtime_state?.start?.runner, r.runtime_state?.end?.runner]).filter((v) => v != null))],
      runs_without_runner: records.filter((r) => r.runtime_state?.end?.runner == null).length,
    },
  };
}
