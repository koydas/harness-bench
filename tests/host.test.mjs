import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePowerMode, parsePowerSource, readHost, assertHost } from '../src/host.mjs';

test('parsePowerMode reads powermode 0/1/2, the older lowpowermode, and nothing', () => {
  assert.equal(parsePowerMode('System-wide power settings:\n powermode            2\n'), 'high-performance');
  assert.equal(parsePowerMode(' powermode 1'), 'low-power');
  assert.equal(parsePowerMode(' powermode 0'), 'automatic');
  assert.equal(parsePowerMode(' lowpowermode 1'), 'low-power');
  assert.equal(parsePowerMode('nothing'), null);
});

test('parsePowerSource reads pmset -g batt', () => {
  assert.equal(parsePowerSource("Now drawing from 'AC Power'\n -InternalBattery-0"), 'AC Power');
  assert.equal(parsePowerSource(''), null);
});

test('readHost never throws when pmset is missing', () => {
  assert.deepEqual(readHost({ run: () => { throw new Error('ENOENT'); } }), { power_mode: null, power_source: null });
});

test('assertHost: a pinned value must match; an unpinned one is only recorded', () => {
  const host = { power_mode: 'low-power', power_source: 'Battery Power' };
  assert.throws(() => assertHost({ power_mode: 'high-performance' }, host, 'at the start'), /power_mode is "low-power" at the start, the series pins "high-performance"/);
  assert.throws(() => assertHost({ power_source: 'AC Power' }, host, 'x'), /power_source/);
  assert.doesNotThrow(() => assertHost(null, host, 'x'));
  assert.doesNotThrow(() => assertHost({ power_mode: 'low-power' }, host, 'x'));
});
