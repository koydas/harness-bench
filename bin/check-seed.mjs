#!/usr/bin/env node
// Does the series' runtime/model pair honour the seed? Run it before the first series on a new pair
// (docs/proposals/gemma4-e4b-as-lever-m.md, point 1a). 4 short calls with the first prompt of the first task (or
// --task): 3 at the config's seed must give one text, the 4th at seed+1 another. Exit 0 when the seed is honoured, 1
// when it is not (do not run a series that pairs runs by seed on that pair), 2 when the check is inconclusive (an
// empty answer, at the cap or not, or a model error): no verdict, rerun. Exit 3 on a usage or config error
// (missing --config, unknown option, unreadable or invalid config, unknown --task, a task whose first prompt cannot be
// built, invalid --max-tokens): one line on stderr, no call.
//
//   node bin/check-seed.mjs --config configs/s08a-model-gemma4-e4b-gguf.json [--task <id>] [--max-tokens <n>]
//
// max_tokens defaults to 64, or 2048 when the config lets the model reason (reasoning_effort other than none): a
// reasoning model spends a short budget before its answer starts (s09a, gpt-oss:20b). An absent reasoning_effort counts
// as none: pass --max-tokens for a model that reasons by default.

import fs from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { listTasks } from '../src/tasks.mjs';
import { firstPrompt, validateConfig } from '../src/runner.mjs';
import { checkSeed, parseMaxTokens, seedOutcome, selectTask, usageOutcome } from '../src/seed_check.mjs';
import { readRuntime } from '../src/runtime.mjs';

// Arguments and config first: an error here is a usage error (exit 3, no stack trace), never a seed verdict.
let config, task, maxTokens, prompt;
try {
  const { values } = parseArgs({ options: { config: { type: 'string' }, task: { type: 'string' }, 'max-tokens': { type: 'string' } } });
  if (!values.config) throw new Error('--config is required');
  config = validateConfig(JSON.parse(await fs.readFile(values.config, 'utf8')));
  task = selectTask(await listTasks(), values.task);
  maxTokens = parseMaxTokens(values['max-tokens'], config);
  prompt = await firstPrompt(config, task);
} catch (err) {
  const { exitCode, message } = usageOutcome(err);
  console.error(message);
  process.exit(exitCode);
}

console.log(`${config.model.model} (${config.runtime}) · ${task.id} · seed ${config.seed} ×3, then ${config.seed + 1} · temperature ${config.temperature} · max_tokens ${maxTokens}`);
// Loaded or not before the first call: on 2026-12-16 the first answer after gemma4:e4b-it-q4_K_M loads differed from
// the next ones (3 checks out of 3), while qwen3:14b did not move. A cold failure is that effect, not a warm one.
const before = await readRuntime(config);
const r = await checkSeed(config, task, { maxTokens, prompt });
const state = await readRuntime(config);
if (state) console.log(`runner ${state.runner ?? 'unknown'} · context ${state.context_length ?? '?'} · ${before ? 'model already loaded' : 'model loaded by this check (first call is the first after a load)'}`);
r.texts.forEach((t, i) => console.log(`  ${i < 3 ? `seed ${config.seed}` : `seed ${config.seed + 1}`} (${r.finish_reasons[i] ?? '?'}): ${JSON.stringify(t.slice(0, 80))}`));
const { exitCode, message } = seedOutcome(r);
if (exitCode === 0) console.log(message);
else console.error(message);
process.exitCode = exitCode;
