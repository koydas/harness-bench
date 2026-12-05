#!/usr/bin/env node
// Task authoring helper: writes reference.json from the files of the fix commit, with path remaps.
//   node bin/ref-from-commit.mjs <repo> <commit> <out-task-dir> <path>[=<fixture path>] …

import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

const [repo, commit, out, ...specs] = process.argv.slice(2);
const changes = specs.map((s) => {
  const [src, dst = src] = s.split('=');
  return { targetPath: dst, content: execFileSync('git', ['-C', repo, 'show', `${commit}:${src}`], { encoding: 'utf8' }) };
});
await fs.writeFile(path.join(out, 'reference.json'), `${JSON.stringify({ source: `${path.basename(repo)}@${commit}`, changes }, null, 2)}\n`);
console.log(changes.map((c) => `${c.targetPath} ${c.content.length}`).join('\n'));
