# ADR-0003: An answer format that carries code outside JSON strings

- **Date:** 2026-11-30
- **Status:** Proposed — amended 2026-11-30 (prediction rejected, `json` kept)

**[F]** observed, **[H]** hypothesis, **[I]** interpretation.

## Context

In every configuration so far the model returns a JSON object whose `file_content` strings hold whole files. ADL's prompts require it (`prompts/generation-system.md`, `generation-user.md`), and the bench sends `response_format: json_object`. A backslash in the code must then be written twice as many times as in the file.

Measured on series `s03` (qwen3:14b, C1 S1 V2), first answers only, so before any feedback:

- **[F]** Every answer is valid JSON (66 of 66 over all attempts). ADL's three-tier parser ([ADL ADR-0015](https://github.com/koydas/autonomous-dev-loop/blob/main/docs/adr/0015-three-tier-json-parsing.md)) never fails: the damage is inside the strings.
- **[F]** 14 of 30 first answers contain a JavaScript file that `node --check` rejects. 11 of them fail at a backslash: T04 ×3, T08 ×3, T09 seeds 1000 and 1002, T10 ×3. The other 3 (T01 seed 1000, T02 seeds 1000 and 1002) are ordinary syntax errors.
- **[F]** Four forms of damage. T04 and T08 write `'\\'` in the raw JSON, decoded to `'\'`. T10 writes `/\n/`, decoded to a line break inside a regular expression. T08 (seeds 1000 and 1001) writes `a\/` in the raw JSON, where `\/` is an escape for `/`: the regular expression ends early. T09 closes the JSON string right after the backslash of `/^#?(\d+)$/` and opens a second object: this is the `changes[1] missing non-empty target_path` loop of s01 to s03. The parser reads that answer faithfully; the model wrote it split.
- **[F]** T09 seed 1001 damages the same expression without breaking the syntax (`(\/d+)` for `(\d+)`), so `node --check` undercounts.
- **[I]** 12 of 30 first answers (T04, T08, T09, T10) carry transport damage. V then spends attempts repairing it, and the bench partly measures JSON escaping instead of the platform.
- **[H]** The model would write these lines correctly outside a JSON string.
- **[H]** Constrained decoding (`json_object`) contributes, above all to T09, where the string closes where a `d` was due. Not separable from the format without its own arm (Decision 5).

## Decision

1. **The format is a configuration field, `answer_format: "json" | "blocks"`, beside the levers.** `json` is the default and is today's behaviour, byte for byte. It is not `S2`: S levels are cumulative constraints, while the format applies to S0 and S1 alike and adds no constraint. Placement decided on 2026-11-30; it fixes the shape of every later record.

2. **The `blocks` format.** Plain text, delimiters alone on their line:

   ```text
   <<<SUMMARY
   One sentence.
   SUMMARY>>>
   <<<FILE src/sync-claude.mjs
   …the complete file, verbatim, no escaping…
   FILE>>>
   ```

   One `FILE` block per file. `BLOCKED` and `PLANNED_FIX` blocks replace `FILE` blocks when the issue cannot be implemented (ADL's blocked protocol).

3. **Reading is strict.** The reader produces the object ADL already expects (`summary`, `changes[{target_path, file_content}]`, `blocked`…) and hands it to the same `decideGeneration`, guards, visible tests and oracle. It rejects, as an unreadable answer: a missing or repeated `SUMMARY`, an unclosed block (the case of a truncated answer), a block without a path, text outside blocks, or a file whose content is wrapped in a Markdown fence. No repair and no guess. The last line break before `FILE>>>` belongs to the file. A fixture or context file that contains a delimiter line stops the series before the first call (none does today).

4. **Prompts.** ADL is not modified. For `blocks` the bench takes ADL's prompts and replaces only the sentences that impose JSON (the opening sentence and `target_path` / `file_content` description, the `BLOCKED` example, "Never output markdown fences, prose, or extra keys", and the final "Output JSON only" line). Each replacement must match exactly once, otherwise the run fails: a change in ADL's prompts must not leave contradictory instructions. S0's prompt and `OUTPUT_SHAPE` in the feedback follow the format. `response_format` is not sent.

5. **How it is measured.** Same model, seeds, levers and pinned host, full series in the same order, under one `record_version`:

   | Arm | Format | `response_format` |
   |---|---|---|
   | A | `json` | `json_object` |
   | B | `json` | none |
   | C | `blocks` | none |

   A against B is the effect of constrained decoding; B against C is the effect of the format. Primary measure: first answers that contain a file `node --check` rejects, or a change without a path. It does not depend on the feedback contract. Secondary: resolution, rejections, tokens. The prompts differ between arms, so first answers differ too and the comparison is **not paired**.

6. **Prediction, fixed before the run.** In arm C the broken first answers of T04, T08, T09 and T10 fall from 11 of 12 to 3 or fewer. If C stays at 8 or more, the transport hypothesis is rejected. If B alone falls to 3 or fewer, constrained decoding is the cause and the format is not needed. Anything in between is reported as inconclusive.

## Alternatives Considered

- **A level `S2`.** It keeps the lever table as the only description of a configuration. Rejected: the format would then be tied to S1, could not be varied at S0, and an S effect would mix constraints with transport.
- **Tell the model to double its backslashes.** Cheapest, and it keeps JSON. It asks for exactly the skill that fails. Kept as a fallback if C is rejected.
- **Array of lines instead of one string.** Each line is still a JSON string with the same escaping. Rejected.
- **Base64 content.** No escaping, but a model of this size does not encode reliably. Rejected.
- **Markdown fences.** Ambiguous as soon as a file contains a fence (Markdown, template strings), the case ADL ADR-0015 protects against. Rejected.
- **Search/replace edits or diffs.** Shorter answers, but they change what the model has to do as well as how it is carried. A separate question.
- **Tool calls.** Arguments are JSON too, and they change the interaction. Rejected here.
- **Repair the JSON on reading** (guess the missing backslash). It would edit the model's code before grading it. Rejected.

## Consequences

- ✅ Code is read as the model writes it. The T09 loop can no longer occur in this form.
- ✅ ADL's guards and the oracle are unchanged: only the reader before them differs.
- ⚠️ In `blocks`, what runs is no longer ADL's exact prompt. A result says "ADL's rules in another format", and a gain is an argument for an ADL change, not a measure of ADL as shipped.
- ⚠️ The problem was found on these 10 tasks, and 4 of them carry the prediction. A gain must be confirmed on tasks that did not suggest the format.
- ⚠️ One more field multiplies configurations. It stays at one value per study: the C/S/V comparisons run on the format this experiment selects.
- ⚠️ Without constrained decoding, unreadable answers may appear (0 of 66 today). They are counted, and they cost attempts.
- ⚠️ Three arms take about 3.5 hours at the pace of s03 (71.5 min per series).

## Amendment (2026-11-30): prediction rejected, `json` kept

**Context.** The three arms ran ([analysis](../../results/s04c-blocks-qwen3-14b/s04c-blocks-qwen3-14b-2026-11-30T1816/ANALYSIS.md)). **[F]** Broken first answers of T04, T08, T09 and T10: A 11 of 12, B 12, C 12. C is above 8, so by Decision 6 the transport hypothesis is rejected; B is above 3, so constrained decoding alone is not the cause. **[F]** 10 of C's 12 are answers the strict reader refuses (unclosed block or Markdown fence) and the other 2 fail `node --check` on a stray fence line. **[F]** Exploratory, after the fact: with the envelope removed, 3 of the 12 are syntactically broken, none at a backslash. **[I]** The hypothesis bundled escaping, which the blocks remove in this sample, with an envelope this model does not keep.

**Decision.**

- **The C/S/V comparisons run on `json` + `json_object`.** Decided on 2026-11-30. `blocks` and `response_format: none` stay available in the code and are not used in those series.
- **The primary measure, made explicit:** an unreadable answer counts as broken. The script did so before the run and Decision 5 did not say it. Counting only files that could be read would give C 2 of 12 and reward a format that cannot be used.

**Consequences.**

- ⚠️ JSON escaping stays a known bias: 14 of 30 first answers of the baseline are broken, 11 of them at a backslash. Every C/S/V result must state it, because V spends attempts on it.
- ⚠️ A format that uses the fence the model writes by itself is a new arm with its own prediction, confirmed on tasks that did not suggest it.
- ⚠️ `finish_reason` is not recorded, so a truncation is not formally told apart from a missing delimiter.
