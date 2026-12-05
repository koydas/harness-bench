// Host conditions that change wall time without changing anything else (s01: the power mode was switched mid-series,
// output throughput went from 11.9 to 20.3 tokens/s). Recorded in every run and pinned per series, like the runtime.

import { execFileSync } from 'node:child_process';

// macOS `pmset -g` → `powermode <n>`: 0 automatic, 1 low power, 2 high performance. `lowpowermode 1` on older systems.
const POWER_MODES = { 0: 'automatic', 1: 'low-power', 2: 'high-performance' };

/** Pure: the power mode named in `pmset -g` output, or null when it reports none. */
export function parsePowerMode(pmsetOutput) {
  const text = String(pmsetOutput ?? '');
  const mode = text.match(/^\s*powermode\s+(\d+)\s*$/m);
  if (mode) return POWER_MODES[mode[1]] ?? `powermode-${mode[1]}`;
  const low = text.match(/^\s*lowpowermode\s+(\d+)\s*$/m);
  if (low) return low[1] === '1' ? 'low-power' : 'automatic';
  return null;
}

/** Pure: `AC Power` / `Battery Power` from `pmset -g batt`, or null. */
export function parsePowerSource(battOutput) {
  const m = String(battOutput ?? '').match(/Now drawing from '([^']+)'/);
  return m ? m[1] : null;
}

/** Current power mode and source; nulls off macOS or when pmset is unavailable. */
export function readHost({ run = (args) => execFileSync('pmset', args, { encoding: 'utf8', timeout: 5000 }) } = {}) {
  const safe = (args) => { try { return run(args); } catch { return ''; } };
  return { power_mode: parsePowerMode(safe(['-g'])), power_source: parsePowerSource(safe(['-g', 'batt'])) };
}

/** Throws when the series pins a power mode or source the host is not in. */
export function assertHost(pinned, host, when) {
  for (const key of ['power_mode', 'power_source']) {
    if (pinned?.[key] != null && pinned[key] !== host[key]) {
      throw new Error(`host ${key} is "${host[key] ?? 'unknown'}" ${when}, the series pins "${pinned[key]}"`);
    }
  }
}
