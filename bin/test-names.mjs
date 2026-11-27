#!/usr/bin/env node
// Task authoring helper: the top-level test names a `node --test` command reports, as JSON, for task.json.
//   node bin/test-names.mjs tasks/<id> existing|hidden [--write]
// existing → on the fixture as is; hidden → on a copy of the fixture with reference.json applied and the hidden files added.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const [dir, which, flag] = process.argv.slice(2);
// Inverse of ADL's tapEscape (eval_grader.mjs): task.json holds the names as written in the test file.
const untap = (n) => n.replace(/\\#/g, '#').replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
const task = JSON.parse(await fs.readFile(path.join(dir, 'task.json'), 'utf8'));
const work = await fs.mkdtemp(path.join(os.tmpdir(), 'test-names-'));
await fs.cp(path.join(dir, task.fixture.dir), work, { recursive: true });
if (which === 'hidden') {
  for (const c of JSON.parse(await fs.readFile(path.join(dir, 'reference.json'), 'utf8')).changes) {
    await fs.mkdir(path.dirname(path.join(work, c.targetPath)), { recursive: true });
    await fs.writeFile(path.join(work, c.targetPath), c.content);
  }
  for (const f of task.grader.hidden_files) {
    await fs.mkdir(path.dirname(path.join(work, f)), { recursive: true });
    await fs.copyFile(path.join(dir, task.grader.dir, f), path.join(work, f));
  }
}
const args = task.grader[`${which}_tests`].command.split(' ').slice(2);
const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...args], { cwd: work, encoding: 'utf8', env: { PATH: process.env.PATH, HOME: work } });
const names = [...r.stdout.matchAll(/^(ok|not ok) \d+ - (.*)$/gm)].map((m) => ({ ok: m[1] === 'ok', name: untap(m[2]) }));
await fs.rm(work, { recursive: true, force: true });
console.log(JSON.stringify(names.map((n) => n.name), null, 2));
const failed = names.filter((n) => !n.ok);
if (failed.length) { console.error(`FAILING: ${failed.map((n) => n.name).join(' | ')}\n${r.stdout.slice(-3000)}`); process.exit(1); }
if (flag === '--write') {
  task.grader[`${which}_tests`].expected = names.map((n) => n.name);
  await fs.writeFile(path.join(dir, 'task.json'), `${JSON.stringify(task, null, 2)}\n`);
}
