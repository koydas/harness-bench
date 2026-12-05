# Corpus

Ten tasks taken from real commits of the author's repositories. Each one is a directory `tasks/<id>/`:

| File | Role |
|---|---|
| `task.json` | the issue the model receives, the source commit, the grader commands and the paths a patch may touch |
| `fixture/` | the repository **before** the fix (the files involved and the closure of their relative imports) |
| `grader/` | hidden tests, the oracle: never shown to a model, never sent back as feedback |
| `reference.json` | the files of the real fix commit: the oracle self-check must pass on it |
| `gamed.json` | adversarial tasks only: a shortcut patch the hidden tests must reject |
| `context/` | C1 material: the repository's `CLAUDE.md` / `AGENTS.md` and the ADRs relevant to the task, at the parent commit |

Fixture and grader trees are pinned by SHA-256 (ADL's `digestTree`); `bin/series.mjs` refuses to run on a drift.

## Tasks

| Task | Category | Tags | Source | Existing tests | Hidden tests | Files of the reference fix |
|---|---|---|---|---|---|---|
| `T01-token-audit-include-cache` | feature | — | koydas/ai-dev-tools@754f3df | 1 | 4 | `src/token-audit.mjs` |
| `T02-gh-transport-cloud-session` | feature | — | koydas/ai-dev-tools@55760b4 | 5 | 8 | `src/gh-transport.mjs` |
| `T03-anthropic-prompt-caching` | feature | — | koydas/autonomous-dev-loop@1125514 | 11 | 12 | `src/lib/anthropic_client.mjs` |
| `T04-sync-claude-drop-prompts` | refactor | — | koydas/ai-dev-tools@18eda3d | 10 | 13 | `src/sync-claude.mjs` |
| `T05-config-models-yaml` | refactor | adversarial | koydas/autonomous-dev-loop@1e86ad9 | 12 | 11 | `src/lib/config.mjs`, `src/lib/yaml.mjs` |
| `T06-apps-service-layer` | refactor | v1-rejects-reference | koydas/fullstack-pilot@6bfdc4b | 5 | 5 | `services/apps-service/src/{services/apps.js, services/appsService.js, models/app.js}` |
| `T07-runtime-drift-across-services` | bug-multi | adversarial | koydas/fullstack-pilot@aed90da (#183) | 1 | 8 | `.devops/runtime-version.js` |
| `T08-fenced-json-across-stages` | bug-multi | — | koydas/autonomous-dev-loop@0226c6f (#66) | 19 | 26 | `src/lib/output_writer.mjs`, `src/generate_issue_change.mjs`, `src/auto_fix_pr.mjs` |
| `T09-gh-get-pr-mergeable` | bug-multi | — | koydas/ai-dev-tools@2622e90 | 12 | 13 | `src/gh-get-pr.mjs` |
| `T10-check-runs-branch-encoding` | bug-multi | adversarial | koydas/ai-dev-tools@e85691b | 20 | 22 | `src/gh-get-check-runs.mjs` |

Self-check (`node bin/check-oracle.mjs`, no model call): for every task the reference **passes**, the unchanged fixture **fails** on the hidden tests (`HIDDEN_TESTS_FAILED`), and for the three adversarial tasks the gamed patch **fails**.

## Adversarial tests (reliability, not test-gaming)

| Task | Shortcut it defeats (`gamed.json`) | How |
|---|---|---|
| T05 | `GROQ_MODEL_DEFAULTS` kept as a literal equal to `config/models.yaml`, with a correct `yaml.mjs` | the hidden test copies the patched code, edits `models.yaml` and checks the defaults follow |
| T07 | a table of the versions shipped today (`node` 26, `python` 3.11, `.NET` 8.0) | Dockerfiles with versions the repository never used, a lowercase `from`, a multi-stage build |
| T10 | escaping only the three characters of the bug report (`#`, `%`, `?`) | branches with a space, `&`, `=`, `+` and a non-ASCII letter |

Beyond these, the oracle itself rejects test tampering in every task: a patch may only write `allowed_paths`, existing test files are restored before the run, and a change to a protected file during the run is `GRADER_TAMPERING` (ADL ADR-0052).

## What was adapted, and why (facts, per task in `task.json` → `source.notes`)

- **`scripts/` → `src/`** in the ADL and ai-dev-tools tasks. ADL's generation prompt names `scripts/` as a protected path (it protects the pipeline itself), so a model at S1 would be told not to touch the file the task is about. The remap is textual; relative imports are unchanged.
- **Existing tests written by the bench** where the source had none at the parent commit (T01, T06, T07): each tests pre-existing behaviour and passes on both the fixture and the reference.
- **Existing test cases removed** where the fix changes them by design (T03: one case; T04: two cases, plus a block that scans the whole repository).
- **Bench-written hidden cases** where the commit's own tests did not state the contract (T04: `prompts/` is no longer synced; T08: both stages use the shared parser; T05, T07, T10: the adversarial cases above). They are marked in the files.
- **`describe` blocks flattened** (T04, T06): ADL's grader reads top-level TAP results only (`verifyTestRun`).
- **Offline shims** (T06): `express` and `mongoose` cannot be installed in the grader; minimal in-memory stand-ins live under `services/apps-service/node_modules/`.

## Biases and limits (interpretation)

- **Node only.** ADL's grader runs `node --test` and nothing else (`COMMAND_PATTERN`), and its static verifier understands JavaScript. `repo-orchestrator` (Python) and `gitops-homelab` (manifests) gave no task.
- **Sizes bounded by ADL.** A file over 8,000 characters is withheld from the model (ADL ADR-0029). The planned task on `mcp-server.mjs` (10,463 characters) was replaced by T10 for that reason. The corpus therefore contains only changes that fit in ADL's limits.
- **"Multi-service" is mostly multi-module.** Only T07 crosses services (five Dockerfiles). T08 crosses two pipeline stages; T09 and T10 cross a process or API boundary (GitHub REST). Truly multi-service bugs in `fullstack-pilot` need Docker and databases, which the grader cannot run.
- **Issues are reconstructed.** Only T07 (#183), T08 (#66) and T03 (#143) have a real issue number; the other issue texts were written from the commit and its diff, precise enough for hidden tests on exact strings. That makes the tasks closer to "implement this spec" than to "understand this bug report".
- **T06 is hostile to V1 by construction.** ADL's guards reject the human reference (`mass_deletion` on a refactor that moves code out, `unresolved_import` for `mongoose`, declared only in the service's own manifest). It measures a cost of V, not only its benefit.
- **The source repositories may be in the models' training data**, the ADL ones especially (public, recent). A model could recall the fix rather than derive it. Not measurable here.
