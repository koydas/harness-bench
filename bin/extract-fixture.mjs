#!/usr/bin/env node
// Extracts a fixture from a real commit: the entry files at <commit> and the closure of their relative imports,
// with optional directory remaps (e.g. scripts/=src/, because ADL's generation prompt names scripts/ as protected).
//
//   node bin/extract-fixture.mjs --repo ~/dev/ai-dev-tools --commit 754f3df^ --entry scripts/token-audit.mjs \
//        [--entry …] [--map scripts/=src/] --out tasks/T01/fixture
//
// Reads git objects only (git show); never checks out or writes to the source repository.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { repo: { type: 'string' }, commit: { type: 'string' }, entry: { type: 'string', multiple: true }, map: { type: 'string', multiple: true, default: [] }, out: { type: 'string' } } });
const show = (p) => execFileSync('git', ['-C', values.repo, 'show', `${values.commit}:${p}`], { encoding: 'utf8', maxBuffer: 64 << 20 });
const maps = values.map.map((m) => m.split('='));
const remap = (p) => maps.reduce((acc, [from, to]) => (acc.startsWith(from) ? to + acc.slice(from.length) : acc), p);
const IMPORT_RE = /(?:import|export)\s[^'"]*?from\s*['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)|import\s+['"](\.{1,2}\/[^'"]+)['"]/g;

const seen = new Set();
const queue = [...values.entry];
while (queue.length) {
  const p = queue.shift();
  if (seen.has(p)) continue;
  let src;
  try { src = show(p); } catch { console.warn(`  missing at ${values.commit}: ${p}`); continue; }
  seen.add(p);
  const dest = path.join(values.out, remap(p));
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, src);
  for (const m of src.matchAll(IMPORT_RE)) {
    const rel = m[1] ?? m[2] ?? m[3];
    queue.push(path.posix.normalize(path.posix.join(path.posix.dirname(p), rel)));
  }
}
for (const p of [...seen].sort()) console.log(`${remap(p)}\t${(await fs.stat(path.join(values.out, remap(p)))).size}`);
