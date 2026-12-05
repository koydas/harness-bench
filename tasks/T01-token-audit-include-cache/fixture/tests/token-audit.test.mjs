import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { auditTokens } from '../src/token-audit.mjs';

let src;

const entry = (model, usage) => JSON.stringify({ timestamp: new Date().toISOString(), message: { model, usage } });

// Session "plain" ranks first without cache (150 vs 20); session "cached" ranks first with it (1 520 vs 150).
before(() => {
  src = mkdtempSync(join(tmpdir(), 'token-audit-'));
  mkdirSync(join(src, 'proj-a'));
  mkdirSync(join(src, 'proj-b'));
  writeFileSync(join(src, 'proj-a', 'plain.jsonl'), entry('m1', { input_tokens: 100, output_tokens: 50 }) + '\n');
  writeFileSync(join(src, 'proj-b', 'cached.jsonl'), [
    entry('m2', { input_tokens: 10, output_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 500 }),
    'not json',
  ].join('\n') + '\n');
});
after(() => rmSync(src, { recursive: true, force: true }));


test("auditTokens default: cache tokens are reported but excluded from model, day and session counts", () => {
  const r = auditTokens({ src });
  assert.deepEqual(r.totals, { input: 110, output: 60, cacheRead: 1000, cacheWrite: 500 });
  assert.equal('includeCache' in r, false);
  assert.deepEqual(r.byModel, { m1: { input: 100, output: 50, total: 150 }, m2: { input: 10, output: 10, total: 20 } });
  assert.deepEqual(r.topSessions.map((s) => [s.project, s.tokens]), [['proj-a', 150], ['proj-b', 20]]);
  assert.deepEqual(Object.values(r.byDay), [170]);
});

