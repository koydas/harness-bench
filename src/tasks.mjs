// A task: an issue, a fixture (the repository before the fix), and a grader (hidden tests, the oracle).
// Same shape as an ADL autofix case (ADL ADR-0052), plus the issue the model receives and the C material.

import fs from 'node:fs/promises';
import path from 'node:path';
import { BENCH_ROOT } from './adl.mjs';

export const TASKS_DIR = path.join(BENCH_ROOT, 'tasks');
export const CATEGORIES = ['feature', 'refactor', 'bug-multi'];

export async function listTasks(dir = TASKS_DIR) {
  const names = (await fs.readdir(dir, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const withTask = [];
  for (const n of names) {
    if (await fs.access(path.join(dir, n, 'task.json')).then(() => true, () => false)) withTask.push(n);
  }
  return Promise.all(withTask.map((n) => loadTask(path.join(dir, n))));
}

export async function loadTask(taskDir) {
  const task = JSON.parse(await fs.readFile(path.join(taskDir, 'task.json'), 'utf8'));
  for (const key of ['id', 'category', 'issue', 'fixture', 'grader']) {
    if (!(key in task)) throw new Error(`${taskDir}/task.json: missing "${key}"`);
  }
  if (!CATEGORIES.includes(task.category)) throw new Error(`${task.id}: category must be one of ${CATEGORIES.join(', ')}`);
  return { ...task, dir: taskDir, fixtureDir: path.join(taskDir, task.fixture.dir), graderDir: path.join(taskDir, task.grader.dir) };
}

/** The input of ADL's evaluatePatch for a patch on this task. */
export function graderInput(task, changes) {
  return {
    output: { schema_version: 1, changes },
    fixtureDir: task.fixtureDir,
    fixtureSha256: task.fixture.sha256,
    graderDir: task.graderDir,
    graderSha256: task.grader.sha256,
    grader: { existing_tests: task.grader.existing_tests, hidden_tests: task.grader.hidden_tests },
    allowedPaths: task.grader.allowed_paths,
    mustNotChange: task.grader.must_not_change ?? [],
    hiddenFiles: task.grader.hidden_files,
  };
}
