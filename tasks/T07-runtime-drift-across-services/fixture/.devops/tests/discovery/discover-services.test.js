// harness-bench (no test covered this script at the source commit): service discovery, the list every
// per-service CI job is built from. It must keep working after the change.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const repoRoot = path.resolve(import.meta.dirname, '../../..');

test('discover-services lists every backend service that has a Dockerfile', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'discover-'));
  try {
    const out = path.join(dir, 'out.txt');
    const r = spawnSync(process.execPath, ['.devops/discover-services.js', out], { cwd: repoRoot, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const line = readFileSync(out, 'utf8').trim();
    const services = JSON.parse(line.replace(/^services=/, ''));
    assert.deepEqual(services.map((s) => s.name).sort(), ['agent-service', 'apps-service', 'dependencies-service', 'services-service']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
