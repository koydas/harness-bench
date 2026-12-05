// V levels derived from a recorded run (ADR-0004, Decision 2): the runner itself, with the recorded answers in place of
// the model. V changes nothing in the first two messages, so a V0 or V1 run is a prefix of the V2 run of the same cell.

import { isDeepStrictEqual } from 'node:util';
import { runOne } from './runner.mjs';

/**
 * The record a run would have had at another V level, with no model call. Throws when the replay sends anything else
 * than what was recorded: the recorded answer would then not be the model's answer to it.
 */
export async function deriveRun(record, task, V) {
  if (V > record.config.levers.V) throw new Error(`V${V} cannot be derived from a V${record.config.levers.V} run`);
  if (record.fixture_sha256 !== task.fixture.sha256 || record.grader_sha256 !== task.grader.sha256) throw new Error(`${record.task}: the task changed since the run`);
  const answers = record.transcript.filter((m) => m.role === 'assistant');
  let n = 0;
  const problem = { message: null };
  const chatImpl = async (_model, { messages }) => {
    const sent = messages.slice(2).map(({ role, content }) => ({ role, content }));
    // The call that failed in the recorded run fails again: the level ends on the same model error.
    if (!answers[n] && record.model_error && isDeepStrictEqual(sent, record.transcript)) throw new Error(record.model_error);
    if (!answers[n] || !isDeepStrictEqual(sent, record.transcript.slice(0, sent.length))) {
      problem.message = `${record.task} seed=${record.config.seed}: V${V} replay departs from the recorded run at answer ${n + 1}`;
      throw new Error(problem.message);
    }
    const reply = answers[n];
    const call = record.calls?.[n];
    n += 1;
    return { content: reply.content, finish_reason: call?.finish_reason ?? null, usage: { input: call?.input ?? null, output: call?.output ?? null }, duration_ms: call?.duration_ms ?? null };
  };
  const config = { ...record.config, levers: { ...record.config.levers, V } };
  const derived = await runOne(config, task, { chatImpl, hostImpl: () => record.host?.start ?? null });
  if (problem.message) throw new Error(problem.message);
  return derived;
}

/** What must match when a level is derived from a series that ran at that level. */
export function sameVerdict(a, b) {
  const pick = (r) => ({ outcome: r.outcome, failure: r.failure, failure_path: r.failure_path, attempts: r.metrics.attempts, resends: r.metrics.resends, escalated: r.metrics.escalated, patch_paths: r.patch_paths, transcript: r.transcript });
  return isDeepStrictEqual(pick(a), pick(b));
}
