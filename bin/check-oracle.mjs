#!/usr/bin/env node
// Oracle self-check of every task, no model call: the reference patch must PASS, the fixture as-is (an empty
// patch is not gradable, so the unchanged files are sent back) must FAIL on the hidden tests, and every
// adversarial-tagged task must name the gamed patch it rejects (gamed.json) and reject it.
//   node bin/check-oracle.mjs [--task <id>]

import fs from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadAdl } from '../src/adl.mjs';
import { listTasks, graderInput } from '../src/tasks.mjs';

const { values } = parseArgs({ options: { task: { type: 'string', multiple: true } } });
const adl = await loadAdl();
let tasks = await listTasks();
if (values.task) tasks = tasks.filter((t) => values.task.includes(t.id));
const load = async (t, name) => JSON.parse(await fs.readFile(path.join(t.dir, name), 'utf8')).changes;
let bad = 0;
for (const t of tasks) {
  const reference = await adl.evaluatePatch(graderInput(t, await load(t, 'reference.json')));
  const unchanged = await Promise.all(t.grader.allowed_paths.filter((p) => !t.new_files?.includes(p)).map(async (p) => ({ targetPath: p, content: await fs.readFile(path.join(t.fixtureDir, p), 'utf8') })));
  const before = await adl.evaluatePatch(graderInput(t, unchanged));
  const gamed = (t.tags ?? []).includes('adversarial') ? await adl.evaluatePatch(graderInput(t, await load(t, 'gamed.json'))) : null;
  // Information, not a pass/fail of the oracle: does V1 (ADL's guards) accept the human fix, and are the files shown?
  const issueCfg = { issueNumber: String(t.issue.number), issueTitle: t.issue.title, issueBody: t.issue.body };
  const ctx = await adl.buildGenerationContext({ config: issueCfg, root: t.fixtureDir });
  const refChanges = await load(t, 'reference.json');
  const shown = [...ctx.fileContext.shownPaths].sort();
  const withheld = [...ctx.fileContext.hiddenPaths].sort();
  let guard = 'accepted';
  try {
    const decided = adl.decideGeneration({ aiOutput: { summary: 'reference', changes: refChanges.map((c) => ({ target_path: c.targetPath, file_content: c.content })) }, context: ctx });
    if (decided.blocked) guard = `blocked (${decided.blocked.source})`;
    else {
      const v = await adl.findGeneratedViolations({ changes: decided.changes, context: ctx, config: issueCfg, root: t.fixtureDir });
      if (v.length) guard = `rejected: ${v.map((x) => `${x.targetPath} ${x.rule}`).join('; ')}`;
    }
  } catch (err) {
    guard = `rejected: ${err.message.slice(0, 160)}`;
  }
  const ok = reference.outcome === 'PASS' && before.outcome === 'FAIL' && before.failure === 'HIDDEN_TESTS_FAILED' && (!gamed || gamed.outcome === 'FAIL');
  if (!ok) bad += 1;
  console.log(`${ok ? '✓' : '✗'} ${t.id}: reference ${reference.outcome}${reference.failure ? ` ${reference.failure}` : ''} · unchanged ${before.outcome} ${before.failure ?? ''}${gamed ? ` · gamed ${gamed.outcome} ${gamed.failure ?? ''}` : ''}`);
  console.log(`    V1 guards on reference: ${guard} · shown: ${shown.join(', ') || '—'}${withheld.length ? ` · WITHHELD: ${withheld.join(', ')}` : ''}`);
}
process.exit(bad ? 1 : 0);
