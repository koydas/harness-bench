// How an answer is carried (ADR-0003): `json` (ADL's own format, the default) or `blocks` (code outside JSON strings).
// Both give the object ADL's decideGeneration expects; nothing after the reader knows the format. Pure functions.

import fs from 'node:fs/promises';
import path from 'node:path';

export const ANSWER_FORMATS = ['json', 'blocks'];

export const BLOCKS_SHAPE = [
  '<<<SUMMARY',
  '<one sentence>',
  'SUMMARY>>>',
  '<<<FILE <relative path>',
  '<the complete new content of the file, verbatim, no escaping>',
  'FILE>>>',
].join('\n');

const BLOCKED_SHAPE = [
  '<<<SUMMARY',
  '...',
  'SUMMARY>>>',
  '<<<BLOCKED',
  '<one sentence>',
  'BLOCKED>>>',
  '<<<PLANNED_FIX',
  '<the change you would make, per file>',
  'PLANNED_FIX>>>',
].join('\n');

// Only the sentences of ADL's prompts that impose JSON. Each must occur exactly once: a change in ADL's wording must
// stop the run, not leave the model with two contradictory formats.
const SYSTEM_SUBSTITUTIONS = [
  ['Return strict JSON with exactly two keys: summary and changes — plus the BLOCKED keys below, only when blocked.',
    `Return plain text blocks in exactly this format, every delimiter alone on its line:\n\n${BLOCKS_SHAPE}\n\nEach FILE block is one object of changes. Repeat the FILE block for every file. Use the BLOCKED blocks below only when blocked.`],
  ['Each object in changes must have target_path (a safe relative path) and file_content (the exact file contents to write).',
    'The path after <<<FILE is the target_path (a safe relative path); the lines up to FILE>>> are the file_content (the exact file contents to write, with no escaping of any kind).'],
  ['Return `{"summary": "...", "changes": [], "blocked": true, "blocked_reason": "<one sentence>", "planned_fix": "<the change you would make, per file>"}`. `blocked` is the JSON boolean `true`; omit it otherwise.',
    `Return these blocks and no FILE block, which means \`blocked: true\`:\n\n${BLOCKED_SHAPE}\n\nOmit the BLOCKED and PLANNED_FIX blocks otherwise.`],
  ['Never output markdown fences, prose, or extra keys.', 'Never output markdown fences around a file, prose outside the blocks, or other blocks.'],
];
const USER_SUBSTITUTIONS = [
  ['Output JSON only: { "summary": "One sentence summary of the generated change", "changes": [ { "target_path": "relative/path/to/file.ext", "file_content": "Exact content to write in the file" } ] }',
    `Output these blocks only:\n\n${BLOCKS_SHAPE}`],
];

function substitute(text, pairs, what) {
  let out = text;
  for (const [from, to] of pairs) {
    const n = text.split(from).length - 1;
    if (n !== 1) throw new Error(`ADL's ${what} prompt holds ${n} times (expected 1): "${from.slice(0, 60)}…" (ADR-0003, Decision 4)`);
    out = out.replace(from, () => to);
  }
  return out;
}

/** ADL's generation prompts with the JSON sentences replaced by the block format. */
export function blocksPrompts({ systemPrompt, prompt }) {
  return { systemPrompt: substitute(systemPrompt, SYSTEM_SUBSTITUTIONS, 'system'), prompt: substitute(prompt, USER_SUBSTITUTIONS, 'user') };
}

const OPEN = /^<<<(?:(SUMMARY|BLOCKED|PLANNED_FIX)|FILE(?:[ \t]+(.*?))?)[ \t]*\r?$/;
const CLOSE = /^(SUMMARY|FILE|BLOCKED|PLANNED_FIX)>>>[ \t]*\r?$/;

/** True when a line of the text could be read as a delimiter. */
export const hasDelimiterLine = (text) => text.split('\n').some((l) => OPEN.test(l) || CLOSE.test(l));

/**
 * Strict reader: no repair, no guess.
 * @returns {{ summary: string, changes: object[], blocked?: true, blocked_reason?: string, planned_fix?: string }}
 */
export function parseBlocks(text) {
  const fail = (message) => { throw new Error(`AI response was not in the block format (${message})`); };
  const blocks = [];
  let open = null;
  for (const [i, line] of String(text).split('\n').entries()) {
    const o = line.match(OPEN);
    const c = line.match(CLOSE);
    if (open) {
      if (o) fail(`line ${i + 1}: ${line.trim()} inside an unclosed ${open.kind} block`);
      if (c && c[1] !== open.kind) fail(`line ${i + 1}: ${line.trim()} closes a ${open.kind} block`);
      if (c) { blocks.push(open); open = null; } else open.lines.push(line);
    } else if (o) {
      open = { kind: o[1] ?? 'FILE', path: (o[2] ?? '').trim(), lines: [] };
      if (open.kind === 'FILE' && !open.path) fail(`line ${i + 1}: <<<FILE without a path`);
    } else if (line.trim() !== '') fail(`line ${i + 1}: text outside a block`);
  }
  if (open) fail(`the ${open.kind} block${open.path ? ` of ${open.path}` : ''} is not closed`);

  const of = (kind) => blocks.filter((b) => b.kind === kind);
  const single = (kind) => { if (of(kind).length > 1) fail(`more than one ${kind} block`); return of(kind)[0]?.lines.join('\n').trim(); };
  const summary = single('SUMMARY');
  if (summary === undefined) fail('no SUMMARY block');
  const reason = single('BLOCKED');
  const planned = single('PLANNED_FIX');
  if (reason === undefined && planned !== undefined) fail('a PLANNED_FIX block without a BLOCKED block');
  if (reason !== undefined && of('FILE').length > 0) fail('both BLOCKED and FILE blocks');

  const changes = of('FILE').map((b) => {
    const body = b.lines.filter((l) => l.trim() !== '');
    if (body.length > 1 && /^```/.test(body[0].trim()) && body.at(-1).trim() === '```') fail(`the content of ${b.path} is wrapped in a Markdown fence`);
    // The line break before FILE>>> belongs to the file.
    return { target_path: b.path, file_content: b.lines.length ? `${b.lines.join('\n')}\n` : '' };
  });
  if (reason === undefined) return { summary, changes };
  return { summary, changes, blocked: true, blocked_reason: reason, planned_fix: planned ?? '' };
}

/** Files of a task that hold a delimiter line: the blocks format cannot carry them. */
export async function delimiterConflicts(task) {
  const hits = [];
  if (hasDelimiterLine(task.issue.body)) hits.push(`${task.id}: issue body`);
  for (const root of [task.fixtureDir, path.join(task.dir, 'context')]) {
    const entries = await fs.readdir(root, { recursive: true, withFileTypes: true }).catch((err) => { if (err.code === 'ENOENT') return []; throw err; });
    for (const e of entries.filter((x) => x.isFile())) {
      const p = path.join(e.parentPath, e.name);
      if (hasDelimiterLine(await fs.readFile(p, 'utf8'))) hits.push(path.relative(task.dir, p));
    }
  }
  return hits;
}
