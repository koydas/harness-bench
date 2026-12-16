// One run: a configuration {C, S, V, M, seed, temperature} on one task → one record (ADR-0001, ADR-0002).

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadAdl } from './adl.mjs';
import { chat } from './model.mjs';
import { contextBlock, initialMessages, feedbackMessage, lenientChanges } from './levers.mjs';
import { graderInput } from './tasks.mjs';
import { summarizeTapFailures } from './feedback.mjs';
import { readHost } from './host.mjs';
import { readRuntime } from './runtime.mjs';
import { ANSWER_FORMATS, parseBlocks } from './answer_format.mjs';

export const MAX_ATTEMPTS = 3;
// 2: V feedback summarises failing tests and restates the output shape; records carry the power mode (ADR-0002 amendment).
// 3: load-time errors keep Node's source excerpt and caret (ADR-0002 amendment of 2026-11-28).
// 4: load errors and quoted values are shown as written, not with TAP's doubled backslashes.
// 5: answer_format and response_format are part of the config (ADR-0003); the json path is unchanged.
// 6: every model call is recorded with its usage, duration and finish_reason (ADR-0004); no message changes.
// 7: model calls over node:http, no 300 s cut; grading-copy paths relative in test feedback (ADR-0002, 2026-12-02).
// 8: the Ollama runner, context and VRAM of the loaded model are recorded at both ends of a run (`runtime_state`), and
//    a series can pin the runner (`runner` in the config); no message changes (ADR-0002, 2026-12-16).
export const RECORD_VERSION = 8;

export function validateConfig(config) {
  const { levers, model, seed, temperature, max_tokens, runtime } = config ?? {};
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!levers || !int(levers.C, 0, 1) || !int(levers.S, 0, 1) || !int(levers.V, 0, 2)) throw new Error('config.levers must be { C: 0..1, S: 0..1, V: 0..2 }');
  if (!model?.base_url || !model?.model) throw new Error('config.model needs base_url and model');
  if (!Number.isInteger(seed)) throw new Error('config.seed must be an integer (pinned)');
  if (typeof temperature !== 'number') throw new Error('config.temperature must be a number (pinned)');
  if (!Number.isInteger(max_tokens)) throw new Error('config.max_tokens must be an integer');
  if (!runtime) throw new Error('config.runtime must name the runtime of the series (ollama | mlx | groq | …)');
  if (config.host != null && (typeof config.host !== 'object' || Array.isArray(config.host))) throw new Error('config.host must be an object, e.g. { "power_mode": "high-performance", "power_source": "AC Power" }');
  if (config.runner != null && (typeof config.runner !== 'string' || !config.runner)) throw new Error('config.runner must name the inference engine to pin, e.g. "llamacpp" (Ollama /api/ps)');
  if (!ANSWER_FORMATS.includes(answerFormatOf(config))) throw new Error(`config.answer_format must be one of ${ANSWER_FORMATS.join(', ')}`);
  if (!['json_object', 'none'].includes(responseFormatOf(config))) throw new Error('config.response_format must be json_object or none');
  if (answerFormatOf(config) === 'blocks' && responseFormatOf(config) !== 'none') throw new Error('config.response_format must be none with answer_format blocks');
  return config;
}

const answerFormatOf = (config) => config.answer_format ?? 'json';
const responseFormatOf = (config) => config.response_format ?? (answerFormatOf(config) === 'json' ? 'json_object' : 'none');

export function recordedConfig(config) {
  const recorded = { levers: config.levers, answer_format: answerFormatOf(config), response_format: responseFormatOf(config), host: config.host ?? null, model: { base_url: config.model.base_url, model: config.model.model, reasoning_effort: config.model.reasoning_effort ?? null }, runtime: config.runtime, seed: config.seed, temperature: config.temperature, max_tokens: config.max_tokens };
  // Only when pinned: a key absent from v7 records would make every later series incomparable with them (compare.mjs).
  if (config.runner != null) recorded.runner = config.runner;
  return recorded;
}

/** V2: the fixture's existing tests on a copy of the patched fixture, existing test files restored first. */
async function runVisibleTests(adl, task, changes) {
  const work = await adl.applyPatchToCopy(task.fixtureDir, changes);
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'harness-bench-home-'));
  try {
    const testFiles = (await listFiles(task.fixtureDir)).filter(adl.isTestFile);
    await adl.restoreGraderFiles(work, task.fixtureDir, testFiles);
    const { command, expected } = task.grader.existing_tests;
    const r = await adl.runCheck({ name: 'visible_tests', command: command.replace(/^node --test/, 'node --test --test-reporter=tap'), timeoutMs: 60_000, outputChars: 500_000 }, { cwd: work, env: adl.graderEnv(home) });
    const complete = r.status === 'pass' && adl.verifyTestRun(r.output_tail, expected).ok;
    return { passed: complete, output: complete ? '' : summarizeTapFailures(r.output_tail, { workDir: work }) };
  } finally {
    await fs.rm(work, { recursive: true, force: true });
    await fs.rm(home, { recursive: true, force: true });
  }
}

async function listFiles(root, rel = '') {
  const out = [];
  for (const e of await fs.readdir(path.join(root, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await listFiles(root, p));
    else out.push(p);
  }
  return out;
}

/**
 * @returns {Promise<object>} the run record (see docs/metrics.md)
 */
/** The messages of a run's first model call (the same for runOne and bin/check-seed.mjs), and the ADL context the guards use. */
export async function firstPrompt(config, task, adl) {
  adl ??= await loadAdl();
  const issueCfg = { issueNumber: String(task.issue.number), issueTitle: task.issue.title, issueBody: task.issue.body };
  const adlContext = await adl.buildGenerationContext({ config: issueCfg, root: task.fixtureDir });
  const messages = initialMessages(config.levers, task, adlContext, await contextBlock(task.dir, config.levers.C), answerFormatOf(config));
  return { messages, json: responseFormatOf(config) === 'json_object', adlContext, issueCfg };
}

export async function runOne(config, task, { chatImpl = chat, now = Date.now, hostImpl = readHost, runtimeImpl = readRuntime } = {}) {
  validateConfig(config);
  const adl = await loadAdl();
  const { levers } = config;
  const answerFormat = answerFormatOf(config);
  const responseFormat = responseFormatOf(config);
  const start = now();
  const hostAtStart = hostImpl();
  const runtimeAtStart = await runtimeImpl(config);
  const { messages, adlContext, issueCfg } = await firstPrompt(config, task, adl);

  const maxAttempts = levers.V === 0 ? 1 : MAX_ATTEMPTS;
  const tokens = { input: 0, output: 0, unreported_calls: 0 };
  const calls = [];
  const events = [];
  let submitted = null;
  let blocked = null;
  let modelError = null;
  let attempts = 0;

  while (attempts < maxAttempts && !submitted && !blocked) {
    attempts += 1;
    let reply;
    try {
      reply = await chatImpl(config.model, { messages, seed: config.seed, temperature: config.temperature, max_tokens: config.max_tokens, json: responseFormat === 'json_object' });
    } catch (err) {
      modelError = err.message;
      break;
    }
    if (reply.usage.input == null || reply.usage.output == null) tokens.unreported_calls += 1;
    tokens.input += reply.usage.input ?? 0;
    tokens.output += reply.usage.output ?? 0;
    calls.push({ input: reply.usage.input, output: reply.usage.output, finish_reason: reply.finish_reason ?? null, duration_ms: reply.duration_ms ?? null });
    messages.push({ role: 'assistant', content: reply.content });
    const sendBack = (kind, detail) => {
      events.push({ attempt: attempts, kind, detail: detail.slice(0, 500) });
      messages.push({ role: 'user', content: feedbackMessage(kind, detail, answerFormat) });
    };

    let aiOutput;
    try {
      aiOutput = answerFormat === 'blocks' ? parseBlocks(reply.content) : adl.parseJsonResponse(reply.content);
    } catch (err) {
      if (levers.V === 0) break;
      sendBack(answerFormat === 'blocks' ? 'format' : 'json', err.message.slice(0, 400));
      continue;
    }

    if (levers.V === 0) {
      submitted = lenientChanges(aiOutput);
      break;
    }

    // V1: ADL's deterministic guards, in the order production applies them.
    let decided;
    try {
      decided = adl.decideGeneration({ aiOutput: aiOutput ?? {}, context: adlContext });
    } catch (err) {
      sendBack('guard', err.message);
      continue;
    }
    if (decided.blocked) {
      blocked = { source: decided.blocked.source ?? null, reason: String(decided.blocked.reason ?? decided.blocked.blocked_reason ?? '').slice(0, 300) };
      break;
    }
    const changes = decided.changes.map((c) => ({ targetPath: c.targetPath, content: c.fileContent }));
    const violations = await adl.findGeneratedViolations({ changes: decided.changes, context: adlContext, config: issueCfg, root: task.fixtureDir });
    if (violations.length > 0) {
      sendBack('guard', violations.map((v) => `- ${v.targetPath ?? v.path ?? ''}: ${v.rule ?? ''} ${v.message ?? v.reason ?? ''}`.trim()).join('\n'));
      continue;
    }

    if (levers.V >= 2) {
      const visible = await runVisibleTests(adl, task, changes);
      if (!visible.passed) {
        sendBack('tests', visible.output);
        continue;
      }
    }
    submitted = changes;
  }

  const oracle = submitted && submitted.length > 0
    ? await adl.evaluatePatch(graderInput(task, submitted))
    : { outcome: 'FAIL', failure: modelError ? 'MODEL_ERROR' : blocked ? 'BLOCKED' : 'NO_PATCH', path: null, checks: [] };

  const rejections = events.filter((e) => e.kind === 'guard').length;
  const runtimeAtEnd = await runtimeImpl(config);
  return {
    record_version: RECORD_VERSION,
    task: task.id,
    category: task.category,
    tags: task.tags ?? [],
    config: recordedConfig(config),
    adl: adl.revision,
    // Sampled at both ends of the run: a change of power mode mid-run shows as two different values.
    host: { start: hostAtStart, end: hostImpl() },
    // The loaded model's runner at both ends: start is null before the first call of a series loads the model.
    runtime_state: { start: runtimeAtStart, end: runtimeAtEnd },
    fixture_sha256: task.fixture.sha256,
    grader_sha256: task.grader.sha256,
    outcome: oracle.outcome,
    failure: oracle.failure,
    failure_path: oracle.path,
    metrics: {
      resolved: oracle.outcome === 'PASS',
      regression: oracle.failure === adl.GRADER_FAILURES.existingTests,
      tampering: oracle.failure === adl.GRADER_FAILURES.tampering,
      attempts,
      rejections,
      resends: events.length,
      escalated: levers.V > 0 && !submitted && !blocked && !modelError,
      blocked: Boolean(blocked),
      tokens,
      wall_ms: now() - start,
    },
    calls,
    feedback: events,
    patch_paths: submitted ? submitted.map((c) => c.targetPath) : [],
    blocked,
    model_error: modelError,
    transcript: messages.slice(2).map((m) => ({ role: m.role, content: m.content })),
    ts: new Date(start).toISOString(),
  };
}
