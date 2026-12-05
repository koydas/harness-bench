// The answer format (ADR-0003): reader, prompt substitution, and the json path left as it was.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadAdl } from '../src/adl.mjs';
import { BLOCKS_SHAPE, blocksPrompts, delimiterConflicts, hasDelimiterLine, parseBlocks } from '../src/answer_format.mjs';
import { answerDefects } from '../src/first_answers.mjs';
import { OUTPUT_SHAPE } from '../src/feedback.mjs';
import { S0_SYSTEM_PROMPT, feedbackMessage, initialMessages } from '../src/levers.mjs';
import { runOne, validateConfig } from '../src/runner.mjs';
import { listTasks, loadTask, TASKS_DIR } from '../src/tasks.mjs';

const R = String.raw;
const file = (p, content) => `<<<FILE ${p}\n${content}FILE>>>\n`;
const answer = (...files) => `<<<SUMMARY\ns\nSUMMARY>>>\n${files.join('')}`;
const adl = await loadAdl();
const tasks = await listTasks();
const contextOf = (t) => adl.buildGenerationContext({ config: { issueNumber: String(t.issue.number), issueTitle: t.issue.title, issueBody: t.issue.body }, root: t.fixtureDir });

test('code is read verbatim: the lines that broke s03 survive, with their final line break', () => {
  const code = R`const a = x.replaceAll('\', '/');` + '\n' + R`const b = /^#?(\d+)$/; const c = /\n/; const d = /a\/(.*?)/;` + '\n\n';
  const r = parseBlocks(answer(file('src/a.mjs', code), file('src/b.mjs', 'x\n')));
  assert.deepEqual(r, { summary: 's', changes: [{ target_path: 'src/a.mjs', file_content: code }, { target_path: 'src/b.mjs', file_content: 'x\n' }] });
});

test('the blocked protocol gives the object ADL expects', () => {
  const r = parseBlocks('<<<SUMMARY\ns\nSUMMARY>>>\n<<<BLOCKED\nwhy\nBLOCKED>>>\n<<<PLANNED_FIX\nfix\nPLANNED_FIX>>>');
  assert.deepEqual(r, { summary: 's', changes: [], blocked: true, blocked_reason: 'why', planned_fix: 'fix' });
});

test('reading is strict: no repair, no guess', () => {
  const f = file('a.mjs', 'x\n');
  for (const [text, message] of [
    [f, /no SUMMARY/],
    [answer(f) + answer(f), /more than one SUMMARY/],
    [answer('<<<FILE a.mjs\nx\n'), /a\.mjs is not closed/],
    [answer('<<<FILE a.mjs\nx\n', f), /inside an unclosed FILE/],
    [answer('<<<FILE\nx\nFILE>>>\n'), /without a path/],
    [answer('<<<FILE a.mjs\nx\nSUMMARY>>>\n'), /closes a FILE block/],
    [`Here it is:\n${answer(f)}`, /line 1: text outside a block/],
    [answer('FILE>>>\n'), /text outside a block/],
    [answer(file('a.mjs', '```js\nx\n```\n')), /Markdown fence/],
    [answer('<<<BLOCKED\nwhy\nBLOCKED>>>\n', f), /both BLOCKED and FILE/],
    [answer('<<<PLANNED_FIX\nfix\nPLANNED_FIX>>>\n'), /without a BLOCKED/],
    [JSON.stringify({ summary: 's', changes: [] }), /text outside a block/],
  ]) assert.throws(() => parseBlocks(text), message, text);
});

test("every task: ADL's prompts lose their JSON sentences and keep everything else", async () => {
  for (const t of tasks) {
    const c = await contextOf(t);
    const b = blocksPrompts(c);
    assert.ok(b.systemPrompt.includes(BLOCKS_SHAPE) && b.prompt.includes(BLOCKS_SHAPE), t.id);
    assert.doesNotMatch(b.systemPrompt, /strict JSON|"changes"|JSON boolean/, t.id);
    assert.doesNotMatch(b.prompt, /Output JSON only/, t.id);
    for (const kept of ['HARD LIMIT: changes must contain 1 to 6 objects', 'PRESERVATION RULE', 'NEVER set target_path under a protected path', 'SELF-CHECK BEFORE RETURNING']) assert.ok(b.systemPrompt.includes(kept), kept);
  }
});

test('a change in the wording of ADL stops the run instead of leaving two formats', async () => {
  const c = await contextOf(tasks[0]);
  assert.throws(() => blocksPrompts({ ...c, systemPrompt: c.systemPrompt.replace('Return strict JSON', 'Return JSON') }), /holds 0 times/);
  assert.throws(() => blocksPrompts({ ...c, prompt: `${c.prompt}\n${c.prompt}` }), /holds 2 times/);
});

test('json stays what it was: ADL prompts and the S0 prompt untouched, same feedback', async () => {
  const c = await contextOf(tasks[0]);
  assert.deepEqual(initialMessages({ S: 1 }, tasks[0], c, 'CTX').map((m) => m.content), [`${c.systemPrompt}CTX`, c.prompt]);
  assert.equal(initialMessages({ S: 0 }, tasks[0], c, '')[0].content, S0_SYSTEM_PROMPT);
  assert.ok(feedbackMessage('json', 'd').endsWith(OUTPUT_SHAPE));
  for (const kind of ['format', 'guard', 'tests']) {
    const m = feedbackMessage(kind, 'd', 'blocks');
    assert.ok(m.endsWith(BLOCKS_SHAPE) && !m.includes('JSON'), kind);
  }
  assert.doesNotMatch(initialMessages({ S: 0 }, tasks[0], c, '', 'blocks')[0].content, /JSON/);
});

test('validateConfig: formats are known, and blocks never asks for JSON decoding', () => {
  const base = { runtime: 't', levers: { C: 0, S: 1, V: 2 }, model: { base_url: 'http://x', model: 'm' }, seed: 1, temperature: 0, max_tokens: 10 };
  validateConfig(base);
  validateConfig({ ...base, response_format: 'none' });
  validateConfig({ ...base, answer_format: 'blocks' });
  assert.throws(() => validateConfig({ ...base, answer_format: 'xml' }), /answer_format/);
  assert.throws(() => validateConfig({ ...base, response_format: 'yes' }), /response_format/);
  assert.throws(() => validateConfig({ ...base, answer_format: 'blocks', response_format: 'json_object' }), /must be none/);
});

test('the runner: blocks resolve a task, an unreadable answer is sent back, the request and the record say so', async () => {
  const dir = path.join(TASKS_DIR, 'T03-anthropic-prompt-caching');
  const task = await loadTask(dir);
  const reference = JSON.parse(await fs.readFile(path.join(dir, 'reference.json'), 'utf8')).changes;
  const good = answer(...reference.map((c) => file(c.targetPath, c.content.endsWith('\n') ? c.content : `${c.content}\n`)));
  const calls = [];
  const run = (extra, replies) => runOne({ series: 't', runtime: 'test', levers: { C: 0, S: 1, V: 2 }, model: { base_url: 'http://x', model: 'm' }, seed: 1, temperature: 0, max_tokens: 10, ...extra }, task, {
    chatImpl: async (_m, call) => { calls.push({ json: call.json, last: call.messages.at(-1).content }); return { content: replies.shift(), usage: { input: 1, output: 1 } }; },
  });
  const r = await run({ answer_format: 'blocks' }, ['not blocks', good]);
  assert.equal(r.outcome, 'PASS');
  assert.deepEqual(r.feedback.map((f) => f.kind), ['format']);
  assert.equal(r.metrics.rejections, 0);
  assert.deepEqual([r.config.answer_format, r.config.response_format], ['blocks', 'none']);
  assert.deepEqual(calls.map((c) => c.json), [false, false]);
  assert.ok(calls[1].last.endsWith(BLOCKS_SHAPE));

  calls.length = 0;
  const jsonAnswer = JSON.stringify({ summary: 's', changes: reference.map((c) => ({ target_path: c.targetPath, file_content: c.content })) });
  const j = await run({}, [jsonAnswer]);
  assert.deepEqual([j.config.answer_format, j.config.response_format, calls[0].json], ['json', 'json_object', true]);
  const n = await run({ response_format: 'none' }, [jsonAnswer]);
  assert.deepEqual([n.config.answer_format, n.config.response_format, calls[1].json], ['json', 'none', false]);
});

test('no task holds a delimiter line today, and one that does is found', async () => {
  assert.deepEqual((await Promise.all(tasks.map(delimiterConflicts))).flat(), []);
  assert.ok(hasDelimiterLine('a\n<<<FILE x.mjs\n') && hasDelimiterLine('FILE>>>') && !hasDelimiterLine('<<<<<<< HEAD\n>>>>>>> b\ncat <<EOF'));
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'hb-'));
  await fs.mkdir(path.join(dir, 'fixture'));
  await fs.writeFile(path.join(dir, 'fixture', 'a.md'), 'x\nFILE>>>\n');
  assert.deepEqual(await delimiterConflicts({ id: 'T', dir, fixtureDir: path.join(dir, 'fixture'), issue: { body: '' } }), ['fixture/a.md']);
  await fs.rm(dir, { recursive: true });
});

test('answerDefects: broken code, a missing path and an unreadable answer are counted in both formats', async () => {
  const parseJson = adl.parseJsonResponse;
  const json = (changes) => JSON.stringify({ summary: 's', changes });
  assert.deepEqual(await answerDefects(json([{ target_path: 'a.mjs', file_content: 'export const a = 1;\n' }]), { parseJson }), []);
  assert.match((await answerDefects(json([{ target_path: 'a.mjs', file_content: R`f('\');` }]), { parseJson }))[0], /^a\.mjs: SyntaxError/);
  assert.deepEqual(await answerDefects(json([{ file_content: 'x' }]), { parseJson }), ['changes[0]: no path']);
  assert.match((await answerDefects('{', { parseJson }))[0], /^unreadable/);
  assert.deepEqual(await answerDefects(answer(file('a.mjs', R`export const a = /^#?(\d+)$/;` + '\n')), { answerFormat: 'blocks', parseJson }), []);
  assert.match((await answerDefects('x', { answerFormat: 'blocks', parseJson }))[0], /^unreadable/);
});
