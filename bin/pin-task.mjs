#!/usr/bin/env node
// Prints (or, with --write, stores) the SHA-256 digests of a task's fixture and grader trees, with ADL's digestTree.
//   node bin/pin-task.mjs tasks/<id> [--write]

import fs from 'node:fs/promises';
import path from 'node:path';
import { loadAdl } from '../src/adl.mjs';

const [dir, flag] = process.argv.slice(2);
const adl = await loadAdl();
const file = path.join(dir, 'task.json');
const task = JSON.parse(await fs.readFile(file, 'utf8'));
task.fixture.sha256 = await adl.digestTree(path.join(dir, task.fixture.dir));
task.grader.sha256 = await adl.digestTree(path.join(dir, task.grader.dir));
console.log(`${task.id}\n  fixture ${task.fixture.sha256}\n  grader  ${task.grader.sha256}`);
if (flag === '--write') await fs.writeFile(file, `${JSON.stringify(task, null, 2)}\n`);
