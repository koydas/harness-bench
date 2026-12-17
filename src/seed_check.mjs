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

/** The check's max_tokens for a config: longer when the series lets the model reason (reasoning_effort other than none). */
export function checkMaxTokens(config) {
  const effort = config.model?.reasoning_effort;
  return effort && effort !== 'none' ? REASONING_CHECK_MAX_TOKENS : CHECK_MAX_TOKENS;
}

/**
 * Pure: the verdict on [seed, seed, seed, seed+1] answers. `finishReasons`, when given, tells an answer that is empty
 * because the cap ran out (`length`, typically inside reasoning) from one the model ended itself.
 */
export function judgeSeed(texts, finishReasons = [], maxTokens = null) {
  const atSeed = texts.slice(0, 3);
  const distinct = new Set(atSeed).size;
  const otherDiffers = !atSeed.includes(texts[3]);
  const capped = texts.some((t, i) => !t && finishReasons[i] === 'length');
  let reason = null;
  if (capped) reason = `an answer is empty and stopped at max_tokens${maxTokens ? ` ${maxTokens}` : ''} (finish_reason length): the budget ran out before the answer began, likely in reasoning. Nothing to compare: rerun with a larger --max-tokens`;
  else if (texts.some((t) => !t)) reason = 'an answer is empty: nothing to compare';
  else if (distinct > 1) reason = `${distinct} distinct answers out of 3 at the same seed`;
  else if (!otherDiffers) reason = 'another seed gives the same answer: the seed may not reach the sampler';
  return { honoured: reason === null, distinct_at_seed: distinct, other_seed_differs: otherDiffers, capped, reason };
}

/**
 * Sends the first prompt of a run on `task` with the config's model, seed and temperature: 3 times at the seed, then
 * once at seed+1, one call at a time. A model error fails the check.
 */
export async function checkSeed(config, task, { chatImpl = chat, maxTokens = checkMaxTokens(config) } = {}) {
  const { messages, json } = await firstPrompt(config, task);
  const texts = [];
  const finishReasons = [];
  for (const seed of [config.seed, config.seed, config.seed, config.seed + 1]) {
    try {
      const reply = await chatImpl(config.model, { messages, seed, temperature: config.temperature, max_tokens: maxTokens, json });
      texts.push(reply.content ?? '');
      finishReasons.push(reply.finish_reason ?? null);
    } catch (err) {
      return { honoured: false, distinct_at_seed: null, other_seed_differs: null, capped: false, reason: `model error: ${err.message}`, texts, finish_reasons: finishReasons, max_tokens: maxTokens };
    }
  }
  return { ...judgeSeed(texts, finishReasons, maxTokens), texts, finish_reasons: finishReasons, max_tokens: maxTokens };
}
