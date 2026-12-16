// Does a runtime/model pair honour the seed? docs/metrics.md (Pinning) assumes one seed gives one text: the V2 − V0
// pairing, the pairing of partial replays and the ADR-0005 noise all rest on it. On 2026-12-16 the bare `gemma4:e4b`
// tag (Ollama's mlx runner) broke it, even at temperature 0, while `qwen3:14b` and `gemma4:e4b-it-q4_K_M` (llamacpp)
// kept it (docs/proposals/gemma4-e4b-as-lever-m.md, point 1). Checked before a series on a new pair.

import { chat } from './model.mjs';
import { firstPrompt } from './runner.mjs';

// Short answers: the check is on the start of the text, where the 2026-12-16 failures already showed, and 4 full
// answers at max_tokens 8192 would take minutes.
export const CHECK_MAX_TOKENS = 64;

/** Pure: the verdict on [seed, seed, seed, seed+1] answers. */
export function judgeSeed(texts) {
  const atSeed = texts.slice(0, 3);
  const distinct = new Set(atSeed).size;
  const otherDiffers = !atSeed.includes(texts[3]);
  let reason = null;
  if (texts.some((t) => !t)) reason = 'an answer is empty: nothing to compare';
  else if (distinct > 1) reason = `${distinct} distinct answers out of 3 at the same seed`;
  else if (!otherDiffers) reason = 'another seed gives the same answer: the seed may not reach the sampler';
  return { honoured: reason === null, distinct_at_seed: distinct, other_seed_differs: otherDiffers, reason };
}

/**
 * Sends the first prompt of a run on `task` with the config's model, seed and temperature: 3 times at the seed, then
 * once at seed+1, one call at a time. A model error fails the check.
 */
export async function checkSeed(config, task, { chatImpl = chat, maxTokens = CHECK_MAX_TOKENS } = {}) {
  const { messages, json } = await firstPrompt(config, task);
  const texts = [];
  for (const seed of [config.seed, config.seed, config.seed, config.seed + 1]) {
    try {
      const reply = await chatImpl(config.model, { messages, seed, temperature: config.temperature, max_tokens: maxTokens, json });
      texts.push(reply.content ?? '');
    } catch (err) {
      return { honoured: false, distinct_at_seed: null, other_seed_differs: null, reason: `model error: ${err.message}`, texts };
    }
  }
  return { ...judgeSeed(texts), texts };
}
