// C and S: what the model is told (ADR-0002). The files shown are the same at every level: ADL's buildFileContext.

import fs from 'node:fs/promises';
import path from 'node:path';
import { OUTPUT_SHAPE } from './feedback.mjs';
import { BLOCKS_SHAPE, blocksPrompts } from './answer_format.mjs';

export const S0_SYSTEM_PROMPT = [
  'You change a code repository to resolve a GitHub issue.',
  'Answer with one JSON object only:',
  OUTPUT_SHAPE,
].join('\n');

export const S0_BLOCKS_SYSTEM_PROMPT = [
  'You change a code repository to resolve a GitHub issue.',
  'Answer with these blocks only, every delimiter alone on its line, one FILE block per file:',
  BLOCKS_SHAPE,
].join('\n');

/** C1 material: every file of the task's context/ directory, sorted, as `### <name>` sections. Empty at C0. */
export async function contextBlock(taskDir, level) {
  if (level === 0) return '';
  const dir = path.join(taskDir, 'context');
  const names = (await fs.readdir(dir).catch(() => [])).filter((n) => !n.startsWith('.')).sort();
  if (names.length === 0) return '';
  const parts = await Promise.all(names.map(async (n) => `### ${n}\n\n${(await fs.readFile(path.join(dir, n), 'utf8')).trim()}`));
  return `\n\n# Repository context (conventions and decisions of this repository)\n\n${parts.join('\n\n')}`;
}

/**
 * The first two messages of a run.
 * @param {{ C: number, S: number }} levers
 * @param {{ issue: { number: number, title: string, body: string } }} task
 * @param {{ systemPrompt: string, prompt: string, fileContext: { block: string } }} adlContext  ADL's generation context
 */
export function initialMessages(levers, task, adlContext, context, answerFormat = 'json') {
  const blocks = answerFormat === 'blocks';
  const s1 = levers.S >= 1 && blocks ? blocksPrompts(adlContext) : adlContext;
  const system = levers.S >= 1 ? s1.systemPrompt : blocks ? S0_BLOCKS_SYSTEM_PROMPT : S0_SYSTEM_PROMPT;
  const user = levers.S >= 1
    ? s1.prompt
    : `Issue #${task.issue.number}: ${task.issue.title}\n\n${task.issue.body}\n\nCurrent repository files:\n\n${adlContext.fileContext.block}`;
  return [
    { role: 'system', content: system + context },
    { role: 'user', content: user },
  ];
}

/** The turn sent back after a rejection (V >= 1). Never contains the hidden tests. */
export function feedbackMessage(kind, detail, answerFormat = 'json') {
  const head = {
    json: 'Your answer could not be read as the required JSON object.',
    format: 'Your answer could not be read as the required blocks.',
    guard: 'Your patch was rejected by the repository guardrails.',
    tests: "Your patch was applied and the repository's existing tests failed.",
  }[kind];
  if (answerFormat === 'blocks') return `${head}\n\n${detail}\n\nReturn the complete corrected answer in exactly this format, one FILE block per file, every block with a path and the full content of the file:\n${BLOCKS_SHAPE}`;
  return `${head}\n\n${detail}\n\nReturn the complete corrected answer as one JSON object of exactly this shape, every change with a non-empty target_path and the full content of the file:\n${OUTPUT_SHAPE}`;
}

/** V0 reads changes leniently: no guard, only the fields the oracle needs. */
export function lenientChanges(aiOutput) {
  const list = Array.isArray(aiOutput?.changes) ? aiOutput.changes : [];
  return list
    .filter((c) => c && typeof c === 'object')
    .map((c) => ({ targetPath: String(c.target_path ?? c.targetPath ?? '').trim(), content: String(c.file_content ?? c.content ?? '') }))
    .filter((c) => c.targetPath !== '');
}
