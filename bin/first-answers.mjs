#!/usr/bin/env node
// Broken first answers of a series (ADR-0003, primary measure). Read-only.
//   node bin/first-answers.mjs results/<series>/<run>/runs.jsonl

import fs from 'node:fs/promises';
import { loadAdl } from '../src/adl.mjs';
import { answerDefects, firstAnswer } from '../src/first_answers.mjs';

const file = process.argv[2];
if (!file) throw new Error('usage: node bin/first-answers.mjs <runs.jsonl>');
const adl = await loadAdl();
const records = (await fs.readFile(file, 'utf8')).trim().split('\n').map((l) => JSON.parse(l));
let broken = 0;
let missing = 0;
for (const r of records) {
  const content = firstAnswer(r);
  if (content === null) { missing += 1; continue; }
  const defects = await answerDefects(content, { answerFormat: r.config.answer_format ?? 'json', parseJson: adl.parseJsonResponse });
  if (!defects.length) continue;
  broken += 1;
  console.log(`${r.task} seed=${r.config.seed}: ${defects.join(' | ')}`);
}
console.log(`\nbroken first answers: ${broken} of ${records.length - missing}${missing ? ` (${missing} runs without an answer)` : ''}`);
