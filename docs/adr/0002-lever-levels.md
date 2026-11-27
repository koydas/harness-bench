# ADR-0002: What each lever level means, operationally

- **Date:** 2026-11-27
- **Status:** Proposed (to revisit after the first series)

## Context

A configuration `{C, S, V, M}` is only comparable across runs if each level has a precise definition that a reader can check in the code. The inventory ([`docs/inventory.md`](../inventory.md) §3.2, §3.4, §4) lists what ADL and ai-dev-tools offer per lever. This ADR fixes the levels used by the runner (`src/levers.mjs`).

## Decision

The same files are shown to the model in every configuration: the files the issue names, as ADL's `buildFileContext` reads them (whole, or withheld past 8,000 characters). Showing the code is not a lever.

| Lever | Level | Meaning |
|---|---|---|
| **C** — persistent context | `0` | Issue only. |
| | `1` | Plus the task's `context/` directory (the repository's `CLAUDE.md` / `AGENTS.md` and the ADRs the fix relied on), appended to the system prompt. |
| **S** — structural constraints | `0` | A generic system prompt: "return JSON `{summary, changes: [{target_path, file_content}]}`". |
| | `1` | ADL's generation prompts (`prompts/generation-system.md`, `generation-user.md`) through `buildGenerationContext`: output schema, 6-file limit, preservation rule, dependency allowlist, blocked protocol. |
| **V** — closed verification | `0` | The first parseable answer is the patch. |
| | `1` | ADL's deterministic guards (`validateAiOutput`, then `findGeneratedViolations`). A rejection is sent back to the model with the rule that fired, up to 3 attempts. |
| | `2` | `1`, plus the fixture's visible tests run on the patched copy; a failure is sent back with the test output, same 3-attempt cap. |
| **M** — model | — | `{ base_url, model, reasoning_effort }`. One runtime per series. |

Pinned per run: `seed`, `temperature`, `max_tokens`. A series is `k` runs per task with seeds `seed, seed+1, …, seed+k-1`.

**Simulated human interventions** are counted, not simulated by a person: `rejections` (guard verdicts sent back), `resends` (all feedback turns, guard or tests), and `escalated` (the attempt cap was reached without an accepted patch: the case a human would have to take over).

The hidden tests are the oracle and are never shown or sent back, at any level.

## Alternatives Considered

- **S0 without file context.** It would mostly measure "the model cannot see the code". Rejected: it inflates the S effect.
- **V with an LLM reviewer** (ADL's review stage). Deferred: it needs a PR-shaped input and a second model call per attempt. It is the natural `V3`.
- **C including `/learn`.** `/learn` does not exist yet (inventory §4). Deferred as `C2`.

## Consequences

- ✅ Each level maps to a function call that is either made or not.
- ⚠️ `V2` uses the visible tests of the fixture, which a model can overfit. The hidden tests include adversarial cases for that reason.
- ⚠️ `S1` also changes the wording the model sees (ADL's prompt is long). An S effect is therefore "ADL's structure", not "structure in general".
