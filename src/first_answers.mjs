// The primary measure of ADR-0003: is the code of a run's FIRST answer readable at all? It does not depend on the
// feedback contract or on the oracle. A file is broken when `node --check` rejects it; an answer is broken when one of
// its JavaScript files is, when a change has no path, or when the answer cannot be read.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseBlocks } from './answer_format.mjs';

/** @returns {Promise<string[]>} what is broken in the answer; empty when nothing is */
export async function answerDefects(content, { answerFormat = 'json', parseJson }) {
  let answer;
  try {
    answer = answerFormat === 'blocks' ? parseBlocks(content) : parseJson(content);
  } catch (err) {
    return [`unreadable: ${err.message.slice(0, 120)}`];
  }
  const defects = [];
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'harness-bench-check-'));
  try {
    for (const [i, c] of (Array.isArray(answer?.changes) ? answer.changes : []).entries()) {
      const target = String(c?.target_path ?? '').trim();
      const source = String(c?.file_content ?? '');
      if (!target) { defects.push(`changes[${i}]: no path`); continue; }
      if (!/\.(mjs|cjs|js)$/.test(target)) continue;
      const esm = target.endsWith('.mjs') || (target.endsWith('.js') && /^\s*(import|export)\b/m.test(source));
      const file = path.join(dir, `f${i}.${esm ? 'mjs' : 'cjs'}`);
      await fs.writeFile(file, source);
      const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      if (r.status !== 0) defects.push(`${target}: ${r.stderr.match(/SyntaxError: .*/)?.[0] ?? 'node --check failed'}`);
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
  return defects;
}

export const firstAnswer = (record) => record.transcript.find((m) => m.role === 'assistant')?.content ?? null;
