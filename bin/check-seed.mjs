#!/usr/bin/env node
// Does the series' runtime/model pair honour the seed? Run it before the first series on a new pair
// (docs/proposals/gemma4-e4b-as-lever-m.md, point 1a). 4 short calls with the first prompt of the first task (or
// --task): 3 at the config's seed must give one text, the 4th at seed+1 another. Exit 1 when the seed is not honoured:
// do not run a series that pairs runs by seed on that pair.
//
//   node bin/check-seed.mjs --config configs/s08a-model-gemma4-e4b-gguf.json [--task <id>] [--max-tokens <n>]
//
// max_tokens defaults to 64, or 2048 when the config lets the model reason (reasoning_effort other than none): a
// reasoning model spends a short budget before its answer starts (s09a, gpt-oss:20b).

import fs from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { listTasks } from '../src/tasks.mjs';
import { validateConfig } from '../src/runner.mjs';
import { checkSeed, checkMaxTokens } from '../src/seed_check.mjs';
import { readRuntime } from '../src/runtime.mjs';

const { values } = parseArgs({ options: { config: { type: 'string' }, task: { type: 'string' }, 'max-tokens': { type: 'string' } } });
if (!values.config) throw new Error('--config is required');
const config = validateConfig(JSON.parse(await fs.readFile(values.config, 'utf8')));
const tasks = await listTasks();
const task = values.task ? tasks.find((t) => t.id === values.task) : tasks[0];
if (!task) throw new Error(`no task ${values.task}`);
const maxTokens = values['max-tokens'] ? Number(values['max-tokens']) : checkMaxTokens(config);
if (!Number.isSafeInteger(maxTokens) || maxTokens < 1) throw new Error('--max-tokens must be a positive integer');

console.log(`${config.model.model} (${config.runtime}) · ${task.id} · seed ${config.seed} ×3, then ${config.seed + 1} · temperature ${config.temperature} · max_tokens ${maxTokens}`);
// Loaded or not before the first call: on 2026-12-16 the first answer after gemma4:e4b-it-q4_K_M loads differed from
// the next ones (3 checks out of 3), while qwen3:14b did not move. A cold failure is that effect, not a warm one.
const before = await readRuntime(config);
const r = await checkSeed(config, task, { maxTokens });
const state = await readRuntime(config);
if (state) console.log(`runner ${state.runner ?? 'unknown'} · context ${state.context_length ?? '?'} · ${before ? 'model already loaded' : 'model loaded by this check (first call is the first after a load)'}`);
r.texts.forEach((t, i) => console.log(`  ${i < 3 ? `seed ${config.seed}` : `seed ${config.seed + 1}`} (${r.finish_reasons[i] ?? '?'}): ${JSON.stringify(t.slice(0, 80))}`));
if (r.honoured) {
  console.log('seed honoured: 1 text at the seed, another at seed+1');
} else {
  console.error(`seed NOT honoured: ${r.reason}`);
  process.exit(1);
}
