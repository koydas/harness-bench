# Experimental report: harness reliability on one local LLM

**Scope:** first studies (s01–s07), 27 November–4 December 2026. This is a synthesis of the recorded analyses and ADR amendments, not a new experiment. The underlying research thesis is that the platform around a model contributes to agentic reliability; the first studies hold the model fixed, so they cannot establish that platform effects outweigh model effects.

## Method

- Ten tasks from real commits across ai-dev-tools, autonomous-dev-loop (ADL) and fullstack-pilot; three adversarial tasks. Each has a pre-fix fixture, reference patch, allowed paths and an executable oracle. See [corpus](corpus.md).
- Fixed model: local `qwen3:14b` on Ollama, temperature 0.7, max output tokens 8192, reasoning off; three seeds per task in the initial comparison (30 runs per cell, **not 30 independent tasks**).
- C toggles persistent repository context; S toggles ADL's structural generation prompts; V0 grades the initial answer, V1 allows guard feedback, V2 adds visible-test feedback (at most three attempts). Existing and hidden tests are evaluated by the final oracle; hidden tests never enter the feedback loop. See [ADR-0002](adr/0002-lever-levels.md).
- The original study fixes predictions and decision thresholds before the new cells run, then records outcomes in amendments. Some baseline outcomes were already known, including the all-on cell of P1; this is not a blind preregistration.

Primary measure is resolved / **all scheduled runs**, counting model errors as unresolved. This differs from `resolution_rate` in generated scorecards, which excludes model and oracle errors; see [metrics](metrics.md).

## 1. Response format: a rejected hypothesis

[ADR-0003](adr/0003-code-answers-outside-json-strings.md) tested whether moving code outside JSON strings would reduce broken first responses. Results on the four affected tasks (12 runs per arm):

| Format | Broken first responses |
|---|---:|
| JSON + constrained decoding | 11/12 |
| JSON, unconstrained | 12/12 |
| Delimited blocks, unconstrained | 12/12 |

The prediction (at most 3 broken responses in the blocks arm; reject at 8 or more) was rejected. Strict block parsing exposed envelope failures; an exploratory post-hoc inspection found only 3 syntactically broken responses without the envelope, but does not change the verdict. JSON was retained. Escaping damage remains a confounder for all subsequent C/S/V comparisons.

Source: [s04 analysis](../results/s04c-blocks-qwen3-14b/s04c-blocks-qwen3-14b-2026-11-30T1816/ANALYSIS.md).

## 2. Live ablation study

[ADR-0004](adr/0004-measuring-c-s-v-effects.md) initially proposed deriving V0 and V1 from V2 transcripts. The live-control check reproduced only 22/30 first answers and verdicts against a required 30/30. The derivation was rejected and all lower-V cells were run live.

Resolved runs out of 30, seeds 1000–1002 ([s05 analysis](../results/s05c-c0s0-qwen3-14b/s05c-c0s0-qwen3-14b-2026-12-01T0901/ANALYSIS.md)):

| Context / structure | V0 | V1 | V2 |
|---|---:|---:|---:|
| C1 S1 | 3 | 3 | 10 |
| C0 S1 | 3 | 3 | 9 |
| C1 S0 | 4 | 4 | 6 |
| C0 S0 | 3 | 3 | 6 |

### Predictions and final verdicts

| Prediction | Observation | Final verdict (4 Dec) |
|---|---|---|
| P1: all on vs all off | +7/30 (10 vs 3); three tasks contribute | Supported |
| P2: V beyond C1 S1 | +6, +2, +3 across three cells | Inconclusive |
| P3: S at V2 | Mean +3.5/30 | Inconclusive (revised) |
| P4: C at V2 | Mean +0.5/30 | Inconclusive |

P1 clears the original +5 threshold and the later noise threshold of 4. When the four JSON-escaping tasks T04, T08, T09 and T10 are excluded, the difference shrinks to +2/18, all from T02. P2 becomes +1 in each remaining cell, and P3 becomes zero. V1 alone recovers no additional resolved runs compared with V0, but changes rejection/escalation behaviour. Inconclusive is not evidence of no effect.

P3 originally met its decision rule. That verdict remains in the historical analysis; the [4 December ADR amendment](adr/0004-measuring-c-s-v-effects.md#amendment-2026-12-04-verdicts-reread-with-the-seed-noise-threshold) records the revised verdict after the seed study. A different threshold for a mean of differences is documented for future studies, not retroactively applied. These rules screen effects; they are not statistical significance tests.

## 3. Repeatability and reliability/cost trade-off

After fixing instrumentation (timeout, leaked temporary paths, handling model-error replays), s06 repeated C1 S1 at V0 and V2 with record version 7. The following is a separate comparison at fixed C and S, not the P1 all-on/all-off comparison.

| Metric | [s06b: V0](../results/s06b-v7-v0-qwen3-14b/s06b-v7-v0-qwen3-14b-2026-12-03T0656/summary.json) | [s06a: V2](../results/s06a-v7-baseline-qwen3-14b/s06a-v7-baseline-qwen3-14b-2026-12-03T0534/summary.json) |
|---|---:|---:|
| Resolved / all runs | 3/30 (10.0%) | 10/30 (33.3%) |
| Regressions / scored runs | 21/29 (72.4%) | 0/30 (0%) |
| Escalations / scored runs | 0/29 | 15/30 (50%) |
| Model errors / all runs | 1/30 | 0/30 |
| Total input / output tokens | 161,652 / 47,667 | 517,954 / 103,031 |
| Total wall time | 33.0 min | 73.7 min |

V2 yields seven more resolutions (+23.3 percentage points), with a higher inference budget: approximately 3.0x total tokens and 2.2x wall time. The zero observed regression count does not establish that all proposed changes were safe: half of V2 runs escalated without an accepted patch. Escalation means a simulated handoff, not a measured human intervention.

The repeated identical configurations (s06a/s06d and s06b/s06c) each agree on all 30 run outcomes; some first answers differ and one V0 pair has no answer on either side. This is outcome repeatability on a fixed setup, not proof of deterministic inference. The earlier hypothesis that the preceding request sequence explains the differences was not supported by these controls.

Source: [s06 analysis](../results/s06a-v7-baseline-qwen3-14b/s06a-v7-baseline-qwen3-14b-2026-12-03T0534/ANALYSIS.md).

## 4. Seed variability

[ADR-0005](adr/0005-seed-noise-study.md) extends two V2 cells to nine seeds per task. Counts below include errors as unresolved.

| Cell | 1000–1002 | 1003–1005 | 1006–1008 | Total |
|---|---:|---:|---:|---:|
| C1 S1 V2 | 10 | 6 | 8 | 24/90 |
| C0 S0 V2 | 6 | 6 | 9 | 21/90 |
| Difference | +4 | 0 | -1 | +3/90 |

The initial difference does not persist at the other seeds; this comparison holds V fixed and does not independently isolate C or S. Only T02, T04 and T10 vary across seeds. The model-based SD of a cell count of 30 is 1.39; the observed SDs across the three blocks are 2.00 and 1.73. The prespecified approximation gives noise thresholds of 4 for unpaired cell differences and 3 for paired V2–V0 differences (assuming negligible V0 variance, not measured on the additional seeds). The estimates are rough lower bounds, not confidence intervals; the independence assumptions are unverified.

The initial C0 S0 block is from v6, the newer blocks from v7. The study accepted this pooling as compatible with the observed counts, but did not rerun that original block on v7.

Source: [s07 analysis](../results/s07a-seeds-c1s1-qwen3-14b/s07a-seeds-c1s1-qwen3-14b-2026-12-04T1208/ANALYSIS.md). For final verdicts, the later ADR amendments take precedence over earlier analysis text.

## 5. What this evidence does and does not establish

**Demonstrated:** versioned evaluation corpus and executable grading, controlled inference configurations, ablation and repeatability controls, experiment artifacts, failure categories, rejection/escalation trade-offs, and explicit revision of conclusions when new uncertainty is measured.

**Not established:** universal harness superiority, model-size trade-offs, training/fine-tuning performance, production SLA or online monitoring, or safety certification. One model and host, a small Node.js corpus drawn from the author's repositories (possible training contamination), reconstructed issues, JSON escaping, and guards that reject a valid reference (T06) limit generalization. Multiple seeds of one task do not provide independent evidence equivalent to new tasks.

The next study should increase corpus diversity and address the format confounder before making wider claims; a cross-model comparison with fixed harness settings is needed to test the full platform-versus-model thesis. These are future experiments, not completed work.

See the [reproducibility guide](REPRODUCIBILITY.md) for commands, provenance and the limits of public auditability.
