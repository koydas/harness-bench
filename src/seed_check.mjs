// Does a runtime/model pair honour the seed? docs/metrics.md (Pinning) assumes one seed gives one text: the V2 − V0
// pairing, the pairing of partial replays and the ADR-0005 noise all rest on it. On 2026-12-16 the bare `gemma4:e4b`
// tag (Ollama's mlx runner) broke it, even at temperature 0, while `qwen3:14b` and `gemma4:e4b-it-q4_K_M` (llamacpp)
// kept it (docs/proposals/gemma4-e4b-as-lever-m.md, point 1). Checked before a series on a new pair.

import { chat } from './model.mjs';
import { firstPrompt } from './runner.mjs';

// Short answers: the check is on the start of the text, where the 2026-12-16 failures already showed, and 4 full
// answers at max_tokens 8192 would take minutes.
export const CHECK_MAX_TOKENS = 64;
// A model that reasons first spends its budget there before the answer starts: gpt-oss:20b (reasoning cannot be
// switched off) gave 4 empty answers at 64 and 2 empty out of 4 at 512, and text in 4 of 4 at 2048 (s09a, 2026-12-16).
export const REASONING_CHECK_MAX_TOKENS = 2048;

/**
 * The check's max_tokens for a config: longer when the series lets the model reason (reasoning_effort set to anything
 * other than none, case ignored). An absent reasoning_effort counts as no reasoning (64): for a model that reasons by
 * default (qwen3 unless told none, gpt-oss always), pass --max-tokens; a capped check says so.
 */
export function checkMaxTokens(config) {
  const effort = config.model?.reasoning_effort;
  return effort && String(effort).toLowerCase() !== 'none' ? REASONING_CHECK_MAX_TOKENS : CHECK_MAX_TOKENS;
}

/**
 * Pure: the `--max-tokens` value of bin/check-seed.mjs. Absent (undefined), the config's default; given, it must be
 * digits only and at least 1 (an empty value, `1e3`, `0x10`, `1.5` or padded whitespace are refused, not defaulted).
 */
export function parseMaxTokens(raw, config) {
  if (raw === undefined) return checkMaxTokens(config);
  const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isSafeInteger(n) || n < 1) throw new Error('--max-tokens must be a positive integer');
  return n;
}

// Exit codes of bin/check-seed.mjs. Inconclusive is no verdict on the pair: the cap ran out before an answer began, the
// model returned an error, or an answer came back empty (nothing to compare). Rerun (with a larger --max-tokens when
// capped); do not refuse the pair on it. A usage or config error (missing --config, unknown option, unreadable or invalid
// config, unknown --task, a task whose first prompt cannot be built, invalid --max-tokens) exits 3 before any model
// call: no check was run.
export const EXIT_HONOURED = 0;
export const EXIT_NOT_HONOURED = 1;
export const EXIT_INCONCLUSIVE = 2;
export const EXIT_USAGE = 3;

/** Pure: the CLI's last line and exit code for a checkSeed result. */
export function seedOutcome(r) {
  if (r.honoured) return { exitCode: EXIT_HONOURED, message: 'seed honoured: 1 text at the seed, another at seed+1' };
  if (r.error != null) return { exitCode: EXIT_INCONCLUSIVE, message: `check inconclusive (model error): ${r.error}` };
  if (r.capped) return { exitCode: EXIT_INCONCLUSIVE, message: `check inconclusive (capped): ${r.reason}` };
  if (r.empty) return { exitCode: EXIT_INCONCLUSIVE, message: `check inconclusive (empty answer): ${r.reason}` };
  return { exitCode: EXIT_NOT_HONOURED, message: `seed NOT honoured: ${r.reason}` };
}

/** Pure: the CLI's one-line stderr message and exit code for an error raised while reading its arguments or config. */
export function usageOutcome(err) {
  return { exitCode: EXIT_USAGE, message: `check-seed: ${err?.message ?? String(err)}` };
}

/** Pure: the task the check runs, the first one when `id` is absent. An unknown id is a usage error, thrown. */
export function selectTask(tasks, id) {
  const task = id === undefined ? tasks[0] : tasks.find((t) => t.id === id);
  if (!task) throw new Error(id === undefined ? 'no task found' : `no task ${JSON.stringify(id)}`);
  return task;
}

/**
 * Pure: the verdict on [seed, seed, seed, seed+1] answers. `finishReasons`, when given, tells an answer that is empty
 * because the cap ran out (`length`, typically inside reasoning) from one the model ended itself. `capped` and `empty`
 * both mean nothing was compared (no verdict on the seed); `capped` takes precedence in `reason`.
 */
export function judgeSeed(texts, finishReasons = [], maxTokens = null) {
  const atSeed = texts.slice(0, 3);
  const distinct = new Set(atSeed).size;
  const otherDiffers = !atSeed.includes(texts[3]);
  const capped = texts.some((t, i) => !t && finishReasons[i] === 'length');
  const empty = texts.some((t) => !t);
  let reason = null;
  if (capped) reason = `an answer is empty and stopped at max_tokens${maxTokens ? ` ${maxTokens}` : ''} (finish_reason length): the budget ran out before the answer began, likely in reasoning. Nothing to compare: rerun with a larger --max-tokens`;
  else if (empty) reason = 'an answer is empty: nothing to compare';
  else if (distinct > 1) reason = `${distinct} distinct answers out of 3 at the same seed`;
  else if (!otherDiffers) reason = 'another seed gives the same answer: the seed may not reach the sampler';
  return { honoured: reason === null, distinct_at_seed: distinct, other_seed_differs: otherDiffers, capped, empty, reason };
}

/**
 * Sends the first prompt of a run on `task` with the config's model, seed and temperature: 3 times at the seed, then
 * once at seed+1, one call at a time. A model error stops the check with no verdict: `error` holds its message
 * (null otherwise), and `honoured` is false. `prompt` ({ messages, json }) defaults to firstPrompt(config, task); the CLI
 * builds it beforehand so that a broken task is a usage error (exit 3), not an uncaught throw.
 */
export async function checkSeed(config, task, { chatImpl = chat, maxTokens = checkMaxTokens(config), prompt = null } = {}) {
  const { messages, json } = prompt ?? (await firstPrompt(config, task));
  const texts = [];
  const finishReasons = [];
  for (const seed of [config.seed, config.seed, config.seed, config.seed + 1]) {
    try {
      const reply = await chatImpl(config.model, { messages, seed, temperature: config.temperature, max_tokens: maxTokens, json });
      texts.push(reply.content ?? '');
      finishReasons.push(reply.finish_reason ?? null);
    } catch (err) {
      return { honoured: false, distinct_at_seed: null, other_seed_differs: null, capped: false, empty: false, reason: `model error: ${err.message}`, error: err.message, texts, finish_reasons: finishReasons, max_tokens: maxTokens };
    }
  }
  return { ...judgeSeed(texts, finishReasons, maxTokens), error: null, texts, finish_reasons: finishReasons, max_tokens: maxTokens };
}
