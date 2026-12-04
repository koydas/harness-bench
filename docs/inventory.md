# Phase 0a — Inventaire

- **Date** : 2026-11-27
- **Portée** : lecture seule. Aucun fichier des repos existants n'a été modifié. Ce fichier est le seul créé.
- **Statut** : en attente de validation avant la phase 0b.

Notation, dans tout le document :

| Marque | Sens |
|---|---|
| **[F]** | Fait observé : commande lancée ou fichier lu, chemin cité |
| **[H]** | Hypothèse : plausible, non vérifiée sur cette machine |
| **[I]** | Interprétation : lecture de ma part des faits, discutable |
| **[M]** | Manque : ce qui n'existe pas ou que je n'ai pas trouvé |

Les chemins sont relatifs à `~/dev/<repo>/` sauf mention contraire.

---

## Résumé en dix lignes

1. **[F]** Machine : Apple M5 Pro (5 cœurs P + 10 cœurs E), **24 Go** de RAM unifiée, macOS 26.7.3. Ollama 0.40.16 tourne, un seul modèle installé : `qwen3:14b` (Q4_K_M, 9,3 Go, capacité `tools`). `mlx-lm` **n'est pas installé**.
2. **[F]** `mac-llm-stack` expose Ollama sur `127.0.0.1:11434`, y compris l'endpoint OpenAI-compatible `/v1` (vérifié : `/v1/models` répond). Il peut servir de couche M, mais il est pensé pour de la délégation depuis Claude Code (MCP), pas pour un bench.
3. **[F]** `autonomous-dev-loop` (ADL) n'utilise **pas de tool calling** : chaque stage fait un appel unique prompt → JSON (`response_format: json_object`). La fiabilité requise côté M est donc celle de la **sortie JSON structurée**, pas du tool calling.
4. **[F]** Un provider local est possible **sans modifier de code** en pointant le client Groq vers Ollama (`GROQ_API_URL`). Un vrai provider `local` touche le chemin par défaut, parce que `PROVIDERS` suppose exactement deux providers (`scripts/lib/config.mjs:43`, `scripts/lib/llm_client.mjs:43`).
5. **[F]** Les gates V d'ADL **ne sont pas désactivables par config**, et c'est voulu (ADR-0021, ADR-0031, ADR-0054). Pour V-off, le bench doit composer lui-même les fonctions de `scripts/lib/*_core.mjs`.
6. **[F]** L'eval harness (ADR-0027) et le grader isolé (ADR-0052) sont très réutilisables : datasets JSONL épinglés par SHA-256, tests cachés, replay, scorecard. **Il n'y a pas de suite `generation`** (EV-02 non construit) et **aucun support de `seed`**.
7. **[M]** **`/learn` n'existe nulle part** dans les quatre repos (ni fichier, ni commit, ni branche). `agent-patterns/README.md` le confirme : « no automated learn step yet » (pattern `reflexive-loop`).
8. **[F]** Dans `ai-dev-tools`, C = règles Claude Code (`rules/` → `~/.claude/rules/ai-dev-tools/`, ADR-015) + CLAUDE.md déployés par `scripts/onboarding.mjs`. Ça agit sur Claude Code (Niveau 1), **pas** sur ADL (Niveau 2, Node headless).
9. **[F]** Dans `agent-patterns`, deux patterns sont mockés au sens strict (`fan-out`, `speculative-race`), et douze appellent l'API Anthropic avec `claude-opus-5-5` codé en dur.
10. **[I]** Conséquence pour la thèse : il y a **deux harnais distincts** (Claude Code + ai-dev-tools, et ADL), avec des leviers C/S/V différents. Il faut choisir lequel on bench d'abord (question Q1).

---

## 1. Matériel

### Faits observés

| Mesure | Valeur | Source |
|---|---|---|
| RAM unifiée | 25 769 803 776 octets = **24 Gio** | `sysctl -n hw.memsize` |
| Puce | **Apple M5 Pro** | `sysctl -n machdep.cpu.brand_string` |
| Cœurs | 5 performance + 10 efficacité | `sysctl hw.perflevel{0,1}.physicalcpu` |
| OS | macOS 26.7.3 (25G342) | `sw_vers` |
| Ollama | 0.40.16, actif, `127.0.0.1:11434` | `ollama --version`, `/api/version` |
| Modèles installés | `qwen3:14b` uniquement : 14,8B, Q4_K_M, contexte natif 40 960, capacités `completion` `tools` `thinking` (thinking **activé par défaut**) | `ollama list`, `ollama show qwen3:14b` |
| Endpoint OpenAI-compatible | `GET /v1/models` répond avec `qwen3:14b` | `curl localhost:11434/v1/models` |
| `mlx-lm` | **absent** : pas de `mlx_lm.server`, pas de module Python, pas d'outil `uv tool` | `which`, `python3 -c 'import mlx_lm'`, `uv tool list` |
| Node | v26.13.0 | `node --version` |

Réglages Ollama en place (`mac-llm-stack/config/stack.env`) : `OLLAMA_FLASH_ATTENTION=1`, `OLLAMA_KV_CACHE_TYPE=q8_0`, `OLLAMA_MAX_LOADED_MODELS=1`, `OLLAMA_KEEP_ALIVE=15m`, `LOCAL_LLM_NUM_CTX=32768`.

### Hypothèses

- **[H]** Le plafond mémoire GPU par défaut est d'environ 65 à 75 % de la RAM, soit 16 à 18 Go (estimation d'ADR-0006 de `mac-llm-stack`, non mesurée ici). On peut le relever avec `sudo sysctl iogpu.wired_limit_mb=…`, mais c'est un réglage système : je ne le ferai pas sans ton accord.
- **[H]** `OLLAMA_NUM_PARALLEL` n'est pas défini, donc Ollama sert les requêtes concurrentes une par une ou presque, selon la mémoire disponible. Ça compte pour `fan-out`, `speculative-race` et `--concurrency` dans les evals.

### Manques

- **[M]** Aucune mesure de débit (tokens/s) ni de qualité n'existe encore : c'est le « À faire » d'ADR-0006 de `mac-llm-stack`, toujours au statut `Proposé`.
- **[M]** Pour la contrainte « runtime fixé par série », il faut installer `mlx-lm` si on veut une série MLX. Aujourd'hui, seule une série Ollama est possible.

### Recommandation de modèles locaux (24 Go)

Contrainte de travail : environ 16 à 18 Go pour poids + cache KV, avec la machine qui sert aussi à l'IDE et au navigateur. Tailles de mémoire, et état actuel du catalogue Ollama / Hugging Face : **[H]**, à confirmer par `ollama show` après le pull. Le catalogue a pu bouger depuis mes connaissances : vérifier avant de figer une série.

| Rôle dans le bench | Modèle | Type | Poids (ordre de grandeur) | Pourquoi |
|---|---|---|---|---|
| **M local principal** | `Qwen3-Coder-30B-A3B-Instruct`, quant ~Q3_K_XL / 3-bit (Ollama via GGUF Unsloth, ou MLX `mlx-community` 3-4 bit) | MoE, ~3B actifs | ~13-14 Go en 3-bit, ~18 Go en Q4 | MoE A3B : rapide malgré 30B paramètres. Famille Qwen, entraînée pour le tool calling et le code. En Q4, trop juste à 24 Go (ADR-0006 l'avait écarté pour ça) ; en 3-bit, ça tient avec un contexte de 16 à 32k. |
| M local alternatif | `qwen3:30b-a3b` (variante instruct 2507) | MoE, ~3B actifs | idem | Même empreinte, généraliste. Sert à séparer « spécialisation code » et « taille ». |
| **M de référence locale (déjà installé)** | `qwen3:14b` Q4_K_M | dense | 9,3 Go (observé) | Déjà présent, tools OK, laisse 32k de contexte. Bon témoin dense face au MoE. |
| M « petit modèle » (prédiction 2) | `qwen3:8b` Q4 | dense | ~5 Go | Plancher : c'est sur lui que l'effet « plateforme compense le modèle » serait le plus visible. |
| Hors Qwen, intra-famille | `gpt-oss:20b` | MoE, ~3,6B actifs | ~13 Go (MXFP4) | ADL tourne en production avec `openai/gpt-oss-120b` sur Groq (`config/models.yaml`). `gpt-oss:20b` en local donne une comparaison **intra-famille** 20b ↔ 120b à plateforme fixe : c'est la mesure la plus propre de « varier M ». |

À éviter : modèles denses de plus de 14B en Q4 (pas de place pour le contexte) ; Qwen3-Coder-30B en Q4 avec 32k de contexte (swap probable, d'après ADR-0006).

**[I]** Pour ADL, le critère de fiabilité n'est pas le tool calling mais le **JSON valide, sans balises `<think>`**. Avec Qwen3, le thinking est activé par défaut (observé). Il faut donc le couper explicitement, ou vérifier que le parser à trois niveaux d'ADL (ADR-0015) le tolère. Le tool calling ne redevient le critère que si on bench Claude Code (question Q1).

---

## 2. `mac-llm-stack`

### Faits observés

- **Ce qu'il fait** (`README.md`, ADR-0002) : installation reproductible (Brewfile + Makefile) d'Ollama comme agent launchd (`launchd/ollama.plist.tmpl`, label `com.mac-llm-stack.ollama`), plus un serveur MCP qui permet à Claude Code de **déléguer** des tâches volumineuses au modèle local.
- **Ce qu'il expose** :
  - le serveur MCP `local-llm` (`mcp/local_llm_server.py`), avec les outils `local_summarize(path, focus)`, `local_extract(path, instructions)`, `local_ask(prompt)` et `local_status()`. Il appelle l'API **native** `/api/chat` d'Ollama, avec `temperature: 0.2` en dur, et fait du map-reduce au-delà d'environ 26k tokens ;
  - la commande `bin/ask-local` (même API native, en streaming) ;
  - indirectement, **Ollama lui-même**, qui sert aussi `/v1/chat/completions` (OpenAI-compatible) sur le même port.
- **Configuration** : source unique `config/stack.env`, que les variables d'environnement surchargent. Liste des modèles dans `config/models.txt`.
- **Conventions** : ADR **en français**, format `# NNNN. Titre`, puis `- **Statut** :` et `- **Date** :`, puis sections Contexte / Décision / Alternatives considérées / Conséquences (`docs/adr/0001-record-architecture-decisions.md`). Statuts : `Proposé` → `Accepté` | `Rejeté` | `Remplacé par NNNN`.
- **État git** : branche `chore/initial-scaffold`, deux commits, rien sur `main` au-delà de l'init.

### Peut-il servir de couche M ?

- **[I]** **Oui, comme runtime** (Ollama supervisé, épinglé à `127.0.0.1`, réglages KV documentés). **Non, comme client** : le serveur MCP et `ask-local` sont des outils de délégation pour Claude Code. Ils fixent la température à 0.2, n'ont pas de seed, et passent par l'API native. Le bench devrait parler **directement** à `/v1/chat/completions`, et laisser `mac-llm-stack` gérer uniquement le cycle de vie du runtime (`make up` / `make down` / `make pull`).
- **[I]** Isolation : `OLLAMA_MAX_LOADED_MODELS=1` et `KEEP_ALIVE=15m` sont adaptés au bench (un modèle à la fois, pas d'éviction pendant une série). En revanche, la délégation MCP de Claude Code partage le même serveur. **Une session Claude Code qui délègue pendant un run pollue la mesure** (contention, et changement de modèle chargé si elle demande un autre modèle).

### Hypothèses

- **[H]** Sur `/v1/chat/completions`, Ollama accepte `seed`, `temperature` et `response_format: {type: json_object}`. Je ne sais pas si le paramètre `think` (pour couper le thinking de Qwen3) passe par cet endpoint, ni sous quelle forme (`reasoning_effort` ?). **À vérifier par un appel test avant la phase 0b.**
- **[H]** Des versions récentes d'Ollama exposeraient aussi une API compatible Anthropic (`/v1/messages`), ce qui permettrait de faire tourner **Claude Code lui-même** sur un modèle local (`ANTHROPIC_BASE_URL`). Non vérifié.

### Manques

- **[M]** Pas de support MLX (ADR-0004 le cite comme alternative, non retenue).
- **[M]** `num_ctx` est réglé globalement (`OLLAMA_CONTEXT_LENGTH` via le plist) ; une série qui veut un autre contexte doit relancer le service (`make ollama-service`). C'est acceptable si « runtime fixé par série ».

---

## 3. `autonomous-dev-loop`

État : branche `main`, propre, dernier commit `b3ca402`. 459 fichiers, ADR-0001 à ADR-0065. ADR **en anglais**, format `# ADR-NNNN: Title`, puis `- **Date:**` et `- **Status:**`, puis Context / Decision / Alternatives Considered / Consequences, avec des amendements datés.

### 3.1 Abstraction des providers

**Faits observés**

- `scripts/lib/llm_client.mjs` : `callLLM(args)` est le point d'entrée unique. La table `PROVIDER_CALLS = { anthropic: callAnthropic, groq: callGroq }` (l. 9). Le repli est calculé par `PROVIDERS.find(p => p !== primary)` (l. 43) : **il suppose exactement deux providers**. Une option `fallback: false` épingle l'appel au provider primaire (utilisée par les evals live).
- `scripts/lib/config.mjs` :
  - `PROVIDERS = ['groq', 'anthropic']`, `DEFAULT_PROVIDER = 'groq'` (l. 43-44) ;
  - sélection par `AI_PROVIDER`, puis `AI_PROVIDER_<STAGE>` (stages : validation, generation, review, autofix, conflicts ; ADR-0032) ;
  - `loadProviderConfig(provider, stage)` lit `config/models.yaml`. **`GROQ_API_URL` surcharge l'URL** (défaut `https://api.groq.com/openai/v1/chat/completions`), et `GROQ_MODEL` le modèle ;
  - une valeur inconnue d'`AI_PROVIDER` ne fait pas échouer le job : elle bascule vers le provider qui a une clé, avec un warning.
- `scripts/lib/groq_client.mjs` : client OpenAI-compatible minimal (`fetch`, `Authorization: Bearer`). Il envoie `model`, `temperature` (défaut 0), `messages` (system + user), `max_tokens`, `response_format` (défaut `json_object`) et `reasoning_effort`. Il retente sur 429/5xx et sur le 413 lié au TPM. **Pas de `tools`, pas de `seed`.**
- `scripts/lib/anthropic_client.mjs` + `config.mjs:121-145` : **pas de température** (« Opus 4.7+ / 5.x reject sampling parameters »), seulement `effort`.
- `config/models.yaml` : les budgets d'entrée sont calibrés pour **8K TPM Groq** (`generation_max_input_tokens: 3500`, `autofix_max_input_tokens: 2500`, …).
- `scripts/lib/autofix_core.mjs:20` : `MODEL_CONTEXT_WINDOW`. Un modèle absent de la table vaut 32 768 sur Groq, et 200 000 sinon.
- `scripts/lib/layered_config.mjs` + `roots.mjs:45` : `ADL_CONFIG_DIR` (chemin absolu) superpose un `models.yaml` propre au repo cible (ADR-0045).
- ADR-0054 : tout writer doit satisfaire deux invariants (garde d'écriture préventive, traçage complet). Les stages propres d'ADL sont « admis » quel que soit le provider, **à condition de passer par `callLLM`**.
- Tool calling : **aucun stage n'en utilise** (aucun champ `tools` dans les clients). Les sorties sont du JSON parsé (`output_writer.mjs: parseJsonResponse`, ADR-0015).

**Ce qu'il faut pour un provider `local`**

Option A, **zéro code** (immédiate, utilisable par le bench depuis l'extérieur) :

```
AI_PROVIDER=groq
GROQ_API_URL=http://127.0.0.1:11434/v1/chat/completions
GROQ_API_KEY=local            # n'importe quelle valeur non vide
GROQ_MODEL=qwen3:14b
GROQ_REASONING_EFFORT=off     # sinon reasoning_effort est envoyé (rejeté ou ignoré, [H])
# ANTHROPIC_API_KEY absent → aucun repli possible, la série reste pure
ADL_CONFIG_DIR=<dir du bench>  # models.yaml avec des budgets adaptés au contexte local
```

- **[I]** Inconvénients : les spans et le journal disent `gen_ai.system = groq`, ce qui fausse la traçabilité (ADR-0041 / ADR-0054, invariant 2), et `MODEL_CONTEXT_WINDOW` retombe à 32 768. Le bench peut corriger l'étiquette dans ses propres métriques, mais les traces d'ADL resteraient fausses.

Option B, **provider `local` réel** (demandé pour la phase 0b, branche dédiée + ADR) :

1. `scripts/lib/local_client.mjs` : copie réduite de `groq_client.mjs`, sans la logique TPM, avec `seed` en option, `LOCAL_API_URL` (défaut `http://127.0.0.1:11434/v1/chat/completions`) et `LOCAL_MODEL`. Pas de clé obligatoire.
2. `config.mjs` : `PROVIDERS` passe à trois, `PROVIDER_KEY_ENV.local`, plus une branche `loadProviderConfig('local')`. Il faut une règle de « présence » pour `local` qui ne soit pas une clé API (par exemple `LOCAL_API_URL` défini).
3. `llm_client.mjs` : remplacer `PROVIDERS.find(p => p !== primary)` par une **politique de repli explicite**. Je propose « `local` n'a jamais de repli et n'est jamais un repli ». Sinon, une série locale pourrait être servie silencieusement par Groq ou Anthropic.
4. `models.yaml` : clés `local_<stage>`, `local_<stage>_max_tokens` et `local_<stage>_max_input_tokens`, plus une entrée dans `MODEL_CONTEXT_WINDOW`.
5. Tests : `llm_client.test.mjs` et `config.test.mjs` existent et couvrent déjà la résolution des providers.

- **[I]** Les étapes 2 et 3 **touchent du code du chemin par défaut** (`config.mjs`, `llm_client.mjs`), même si le comportement par défaut ne change pas. La contrainte « sans modifier le chemin par défaut » se lit donc soit « sans changer le comportement par défaut » (tenable, et prouvable par les tests existants), soit « sans toucher ces fichiers » (alors seule l'option A reste). → **Question Q3.**
- **[I]** Le tool calling n'est pas nécessaire pour ADL. Il le deviendrait seulement si le bench pilote un agent à outils (Claude Code, ou un agent maison).

### 3.2 Gates et stages qui correspondent à V

**Faits observés** (références : `docs/autonomy-levels.md` §« Simple task », ADR cités)

| Gate | Où | ADR | Hors GitHub ? | Désactivable par config ? |
|---|---|---|---|---|
| Validateur d'issue (score, blockers B1 à B4, label `ready-for-dev`) | `scripts/lib/issue_validator.mjs`, `validate-issue.yml` | 0001, 0009 | oui (`validateIssue({ callGroq })`) | non. On peut le contourner en posant le label à la main |
| Portée de sortie : 6 fichiers max, chemins relatifs, 16 000 caractères par fichier | `output_writer.mjs: validateAiOutput` | 0003 | oui | non |
| Chemins protégés (plancher + config) | `protected_paths.mjs`, `config/protected-paths.yaml` | 0021, 0044 | oui | on peut **étendre** la liste, pas descendre sous le plancher `PROTECTED_FLOOR` (l. 16) |
| Garde de rétrécissement, de suppression et de nombre de tests | `autofix_guard.mjs: findUnsafeChanges`, `output_writer.mjs: isDestructiveShrink`, `test_cases.mjs` | 0021 amend., 0029 | oui | non (constantes `MAX_DELETED_LINE_RATIO`, `SHRINK_GUARD_*`) |
| Vérificateur statique : format de module, signatures exportées, imports non résolus | `static_verifier.mjs: findGuardrailViolations` | 0019 | oui | non |
| Blocage déterministe de génération (denylist, notes only) | `generation_blocked.mjs` | 0029 amend. | oui | non |
| Revue PR par LLM + preuves outillées (un check rouge force `REQUEST_CHANGES`, une preuve manquante retient l'approbation) | `pr_review.mjs`, `review_decision.mjs: resolveReviewDecision`, `review_evidence.mjs` | 0024, 0026, 0038, 0049, 0063, 0064, 0065 | **partiel** : la décision est pure, mais le script lit la PR sur GitHub | `config/review-evidence.yaml` règle les commandes de preuve, pas la présence de la gate |
| Boucle revue → auto-fix, 3 tentatives max | `auto_fix_pr.mjs`, labels `auto-fix-attempt-N` | 0006, 0034 | non (labels GitHub) | non |
| Disjoncteur : 3 échecs identiques → `needs-human` | `circuit_breaker.mjs` (`BREAKER_THRESHOLD = 3`) | 0050 | oui (fonctions pures) | non |
| Gates de couverture | `config/coverage-gates.json`, `coverage_gates.mjs` | 0012, 0033 | oui | seuils dans le JSON, en ratchet |
| CI : tests, changelog | `.github/workflows/test.yml`, `changelog-check.yml` | 0008, 0016 | n/a | n/a |
| Gates d'eval (ratchet) | `eval_suites.mjs: thresholds` | 0031 | oui | ne peuvent que se resserrer (ADR-0031) |

- **[F]** Aucune variable d'environnement ni clé de config ne désactive une gate. La liste des `process.env.*` lus dans `scripts/` ne contient aucun interrupteur de ce type. ADR-0021 a explicitement rejeté un drapeau d'opt-in, et ADR-0054 rejette les « exceptions par provider en config ».
- **[I]** C'est une propriété du harnais, pas un manque : V-on/V-off **ne doit pas** devenir un drapeau dans ADL. Ce serait exactement la « self-hosting failure » qu'ADR-0021 refuse. Le bench doit donc construire **son propre pilote**, qui importe les fonctions pures (`generation_core.mjs`, `autofix_core.mjs`, `static_verifier.mjs`, `autofix_guard.mjs`, `review_decision.mjs`, `circuit_breaker.mjs`) et les appelle ou non selon la config. Ça renforce l'argument de l'ADR-0001 de `harness-bench` (piloter de l'extérieur).
- **[I]** Granularité de V proposée pour le bench : **V0** = aucune garde, patch écrit tel quel ; **V1** = gardes déterministes (portée, chemins protégés, rétrécissement, vérificateur statique) ; **V2** = V1 + boucle reviewer → auto-fix avec tests visibles comme preuve, 3 tentatives, plus le disjoncteur. Les tests cachés restent **l'oracle** et ne font jamais partie de V.

**Manques**

- **[M]** La boucle revue ↔ auto-fix n'existe que sous forme de workflows GitHub déclenchés par labels. Il n'y a pas d'orchestrateur local qui l'enchaîne : le bench devra la recomposer (c'est aussi le rôle du prototype `prototypes/langgraph-loop/`, ADR-0039, non lu en détail).

### 3.3 Eval harness et scorecard (ADR-0027)

**Faits observés**

- `scripts/lib/eval_harness.mjs` : chargement d'un dataset JSONL (`{ id, tags, input, expected }`), runner avec répétitions et concurrence bornée (`runSuite`), `createRecordingLLM` / `createReplayLLM` (chaque réponse brute est stockée et rejouable sans appel), `summarize` (moyenne par scorer, `error_rate`, précision / rappel / F1, `consistency` sur les répétitions, latence p50/p95, tokens estimés), `checkThresholds`, `formatReport`. Il exporte aussi la détection de quota épuisé et l'estimation du budget de tokens.
- `scripts/lib/eval_suites.mjs` : trois suites, `validation`, `review` et `autofix`. Chaque suite est un objet `{ name, run(input, { llm }), scorers, thresholds }`, qui **réutilise le code de production**.
- `scripts/run_evals.mjs` : interface en ligne de commande (`--suite`, `--repeats`, `--concurrency`, `--replay`, `--tags`). Elle passe par `callLLM` avec `fallback: false`, et écrit `evals/results/<suite>-<runId>.json` et `evals/history.jsonl`.
- ADR-0052 + `scripts/lib/eval_grader.mjs`, `autofix_eval_adapter.mjs`, `autofix_eval_grading.mjs`, `scripts/grade_autofix_eval.mjs` : **evals exécutables**. La fixture et le grader sont épinglés par SHA-256. Les tests cachés (`evals/graders/autofix/<case>/test/hidden.check.mjs`) ne sont jamais dans un prompt. Le grader applique le patch dans une copie temporaire. Résultats possibles : `GRADER_TAMPERING`, `TESTS_INCOMPLETE`, `ERROR`, `BLOCKED_EXPECTED`. Le flux va dans un seul sens : modèle → grader sans secrets → score.
- Scorecard (`scripts/lib/eval_scorecard.mjs`) : le run publié contient `run_id`, `ts`, `model`, `repeats`, `dataset`, `dataset_sha256`, `n_cases`, `n_runs`, `passed`, `failures`, `scores` (moyennes), `per_class`, `error_rate`, `consistency`, `latency_p95_ms`, `tokens_est`, `cost_est`, `coverage`, `known_gap`. `formatScorecard` produit le Markdown : une table métrique / valeur avec Δ (calculé seulement à dataset identique) et une table d'historique. Depuis l'amendement du 2026-10-04, la publication se fait sur GitHub Pages, et seuls les runs live sont acceptés (les replays sont rejetés).
- Dataset `autofix` : quatre cas `PATCH` et deux cas de refus (`refuse-protected-docs-only`, `refuse-withheld-large-file`), dans `evals/datasets/autofix.jsonl`.

**Réutilisable pour un bench externe**

| Élément | Réutilisation | Remarque |
|---|---|---|
| Format de cas `{ id, tags, input, expected, fixture, grader }` + épinglage SHA-256 (`digestTree`) | **tel quel** | C'est le bon format pour le corpus de dix tâches |
| Grader (application du patch, tests cachés, détection de tampering) | **tel quel**, importé | Point fort : il mesure déjà la « fiabilité vs gaming » (tampering, `must_not_change`) |
| `summarize`, `computeConsistency`, `percentile`, `checkThresholds` | importés | `consistency` donne déjà une mesure de variance sur k runs |
| Replay | concept repris | Permet de re-scorer gratuitement un changement de scorer |
| `toScorecardRun` + `formatScorecard` | **format repris** pour le scorecard du premier run | Il faut ajouter des champs : `config: {C,S,V,M}`, `runtime`, `seed`, `temperature` |
| `run_evals.mjs` | **non** : il mesure *un stage* et suppose une suite enregistrée dans `SUITES` | C'est l'argument de l'ADR-0001 du bench |

**Manques**

- **[M]** Pas de suite `generation` (EV-02, « Still to build », `docs/evals.md:280`). Or la génération depuis une issue est le cœur du corpus « feature bornée ». L'adaptateur de génération est à écrire côté bench.
- **[M]** Pas de `seed` dans aucun client ni dans le harness.
- **[M]** Tokens : estimation chars/4, sauf quand le provider renvoie `usage` (Groq et Ollama renvoient `usage` en OpenAI-compat **[H]** pour Ollama).
- **[M]** **Température non épinglable sur Anthropic** (`claude-opus-5-5`, `claude-sonnet-5-5` rejettent les paramètres d'échantillonnage). La comparaison « frontier avec C/S/V off » de la prédiction 2 ne peut donc pas épingler la température côté frontier. → **Question Q5.**

### 3.4 Leviers C et S déjà présents dans ADL (pour mémoire)

- **[F]** C : les « lessons » (ADR-0051, `lessons_loader.mjs`), injectées dans les prompts système de `generation` et d'`autofix` (`generate_issue_change.mjs:152`, `auto_fix_pr.mjs:314`), lues depuis la branche `metrics` sur GitHub. Pour la revue : ADR liés, impact et mentions dans la doc (`pr_review.mjs:336-341`).
- **[F]** S : templates de prompt `prompts/*-system.md` / `*-user.md`, schéma de sortie JSON `changes[]`, injection des fichiers pertinents (`file_injector.mjs`), cap de six fichiers.
- **[M]** Pas de scaffold ou de template de code généré *avant* la génération : S au sens « espace de solution réduit » se limite aujourd'hui au schéma de sortie et à la portée.

---

## 4. `ai-dev-tools`

### Faits observés

- **`/learn` : absent.** Recherche de `/learn`, `learn.md` et `learnings` dans les quatre repos : aucun résultat pertinent. Aucun commit ni branche distante dont le nom contient « learn » (`git log --all`, `git branch -a`). Les commandes réelles sont dans `commands/*.md` : `ac-check`, `bug-seeker`, `check-releases`, `context-read`, `demo-prep`, `issue-code-generation`, `issue-notes`, `loop-insights`, `pr-fixer`, `pr-review`, `resume`, `sync-ai-dev-tools`, `token-audit`.
- **Chargement de CLAUDE.md et des règles** :
  - `scripts/onboarding.mjs:32-49` déploie `workspace/CLAUDE.md` → `<workspace>/CLAUDE.md` (ici `~/dev/CLAUDE.md`) et `workspace/.claude/CLAUDE.md` → `~/.claude/CLAUDE.md`, puis crée le lien `~/.claude/rules/ai-dev-tools` → `~/dev/ai-dev-tools/rules` (vérifié : le lien existe) ;
  - ADR-015 : les règles sans frontmatter (`scope-guard`, `wiki-first`, `git-conventions`, `branch-pr`) sont chargées **à chaque session**, celles avec `paths:` au premier accès à un fichier correspondant ;
  - `commands/` et `agents/` sont copiés dans `~/.claude/` par `/sync-ai-dev-tools`.
- **Autre levier C** : la Context Shunt (ADR-022, `hooks/hooks.json`, `scripts/context-shunt-hook.mjs`), opt-in par `AI_DEV_TOOLS_CONTEXT_SHUNT=1`. Elle délègue les grosses lectures à Haiku.
- **Eval existante réutilisable** : `evals/code-reviewer/cases.json` + `scripts/eval-run.mjs`. Les cas viennent de vrais défauts de PR (`base` / `head` / `fixed_head`) ; le run lance `claude -p` dans un **repo isolé ne contenant que l'historique jusqu'au commit revu**, avec notation déterministe, plancher en ratchet (`eval-floor.mjs`) et regrade sans appel LLM.
- Conventions : ADR **en anglais**, format `# ADR-0NN — Title`, puis `**Status:**` et `**Date:**`.

### Comment rendre C activable / désactivable proprement

**[I]** Le levier C de ce repo agit sur **Claude Code**. Le basculer en éditant `~/.claude/` ou `~/dev/CLAUDE.md` serait sale (état global partagé avec ton travail, et non reproductible). Proposition :

1. **Isolation par répertoire de config** : chaque run Claude Code reçoit un `CLAUDE_CONFIG_DIR` (ou un `HOME`) temporaire, construit par le bench. Avec **C-on**, on y copie (pas de lien symbolique : ADR-015, perte n°6) `rules/`, le `CLAUDE.md` global et les agents et commandes ; avec **C-off**, le répertoire est vide. Le repo de la tâche est un clone isolé (le modèle d'`eval-run.mjs`), dont le `CLAUDE.md` et les `docs/adr/` sont présents ou retirés selon C. **[H]** : il faut vérifier que `CLAUDE_CONFIG_DIR` isole bien les règles et la mémoire dans la version installée de Claude Code, et vérifier les options de `claude -p` (`--setting-sources`, etc.) avant de s'y fier.
2. **C pour ADL** : C-on = lessons + ADR liés + documents du repo cible présents ; C-off = prompt système nu. Comme pour V, sans toucher ADL : le pilote du bench appelle les fonctions de contexte, ou ne les appelle pas.
3. **C comme variable graduée plutôt que binaire** : C0 (rien), C1 (CLAUDE.md seul), C2 (+ ADR), C3 (+ index `/learn`, une fois qu'il existe). Ça évite de confondre « plus de tokens dans le prompt » et « meilleur contexte ».

### Manques

- **[M]** `/learn` est à concevoir avant de pouvoir être un levier mesuré. Le pattern `reflexive-loop` et ses risques (prolifération des règles, régression silencieuse) sont décrits dans `agent-patterns/patterns/reflexive-loop/README.md:61-63`. → **Question Q4.**
- **[M]** Ce repo n'a aucun moyen de pointer Claude Code vers un modèle local. C'est faisable seulement si l'endpoint compatible Anthropic d'Ollama existe et fonctionne (hypothèse du §2), ou via un proxy.

---

## 5. `agent-patterns`

### Faits observés

- 21 patterns dans `patterns/<nom>/` (`README.md` + `impl.mjs`, parfois `impl.test.mjs`), plus un site de simulation déterministe (`site/`, moteur `site/src/engine/rng.ts`).
- **Mockés** (sans aucun appel LLM) :
  - `fan-out/impl.mjs` : `worker()` = `setTimeout` aléatoire, `aggregator()` concatène, `decompose()` renvoie trois sous-tâches codées en dur ;
  - `speculative-race/impl.mjs` : `runStrategy()` = `sleep` annulable (avec `FAIL_STRATEGY` et `HANG_STRATEGY` pour simuler les échecs), `selector()` prend le premier candidat ;
  - `label-driven-state-machine`, `read-only-meta-loop` : simulations déterministes, sans LLM par conception ;
  - `escalation-ladder` : « stubbed model with a post-check » (README).
- **Appellent l'API Anthropic** (`@anthropic-ai/sdk`, `model: "claude-opus-5-5"` en dur, douze occurrences) : `ac-traceability`, `bounded-feedback-injection`, `checkpoint-resume`, `critic-pair`, `human-gate`, `loop-with-guard`, `reflexive-loop`, `router`, `sequential-pipeline`, `staged-prompt-separation`, `tool-grounded-review`, `typed-evidence-chain`, `validator-first`.
- Le README marque `fan-out`, `speculative-race`, `reflexive-loop`, `escalation-ladder` et `resumable-approval-gate` comme « Reference only ».

### Ce qu'il faudrait pour les rendre réels contre un endpoint local

1. **Un client commun** `patterns/_lib/llm.mjs` (OpenAI-compatible, `baseURL` + `model` + `seed` + `temperature` depuis l'environnement), plutôt que de recopier `new Anthropic()` dans chaque `impl.mjs`. Les douze patterns Anthropic pourraient alors tourner aussi en local. **[I]** C'est un changement transversal : à décider avant de toucher au repo.
2. **`fan-out`** : `decompose` et `aggregator` deviennent des appels LLM avec une sortie JSON (liste de sous-tâches, synthèse), et `worker` un appel par sous-tâche. Côté runtime, il faut `OLLAMA_NUM_PARALLEL ≥ 2`, sinon le parallélisme est fictif (sérialisé par Ollama), et la mémoire KV est multipliée par le nombre de slots. À 24 Go avec un modèle 30B-A3B, il faudra probablement deux slots maximum et un contexte réduit **[H]**.
3. **`speculative-race`** : `runStrategy` devient un appel LLM par stratégie, avec un `AbortSignal` transmis à `fetch`. Le `selector` **ne doit pas être un LLM juge seul** (ADR-0052 d'ADL rejette ce cas) : il faut un sélecteur par tests (le grader), ce qui rejoint directement le bench.
4. **Déterminisme** : avec `seed` et `temperature: 0` épinglés, garder les variables `FAIL_STRATEGY` / `HANG_STRATEGY` pour les chemins d'échec.
5. **[I]** Pertinence pour la thèse : `speculative-race` avec sélection par tests est **un levier V** (vérification fermée sur N candidats) qui pourrait compenser M. Il mérite d'être une configuration du bench plutôt qu'une démo.

### Manques

- **[M]** Aucun pattern n'accepte aujourd'hui un `baseURL` configurable.

---

## 6. Repos hors de `~/dev`

- **[F]** `fullstack-pilot`, `repo-orchestrator` et `gitops-homelab` ne sont **pas présents localement** : ni dans `~/dev`, ni dans les sous-répertoires directs de `~`.
- **[F]** Ils sont cités comme publics : `agent-patterns/README.md` les lie à `github.com/koydas/…`. `fullstack-pilot` y est associé à `stateful-upgrade-verification` (CI d'upgrade de base de données), `repo-orchestrator` au spike LangGraph `resumable-approval-gate`.
- **[I]** Pour le corpus de dix tâches avec des « bugs multi-services », `fullstack-pilot` (stack complète) et `gitops-homelab` sont probablement les meilleures sources. ADL et ai-dev-tools fournissent surtout des features bornées et des refactors Node. → **Question Q6.**

---

## 7. Questions ouvertes (décisions ambiguës et coûteuses à défaire)

Je n'ai tranché aucune de ces questions. Pour chacune, je donne une recommandation, avec ce qui la rendrait fausse.

**Q1. Quel harnais bench-t-on en premier : ADL (Niveau 2) ou Claude Code + ai-dev-tools (Niveau 1) ?**
Ils n'ont pas les mêmes leviers. ADL : C = lessons / ADR, S = schéma JSON et portée, V = gardes et revue ; M via l'API ; **pas de tool calling**. Claude Code : C = CLAUDE.md, règles et `/learn` ; S = agents et commandes ; V = gates des commandes ; M local seulement si l'endpoint Anthropic d'Ollama fonctionne.
*Reco* : **ADL d'abord**. M y est déjà interchangeable par endpoint, la phase 0b demande un provider ADL, et le grader existe. Claude Code viendrait en série 2. Ce qui rendrait la reco fausse : si ta thèse vise d'abord l'usage interactif.

**Q2. Langue et format d'ADR pour `harness-bench` ?**
Trois conventions coexistent : français `NNNN. Titre` (`mac-llm-stack`), anglais `ADR-NNNN:` (ADL), anglais `ADR-0NN —` (ai-dev-tools).
*Reco* : **anglais, format ADL** (`ADR-NNNN: Title`, Date / Status, Context / Decision / Alternatives Considered / Consequences), parce que le bench pilote ADL et réutilise son vocabulaire (scorecard, grader). Alternative : le français, comme ce document et `mac-llm-stack`.

**Q3. Provider `local` : quelle lecture de « sans modifier le chemin par défaut » ?**
(a) Option A seulement (variables d'environnement, aucun fichier d'ADL modifié) ; (b) option B sur une branche, avec `config.mjs` et `llm_client.mjs` modifiés mais un comportement par défaut prouvé identique par les tests existants.
*Reco* : **(a) pour le premier run**, puis (b) sur sa branche avec son ADR. Le bench ne dépend alors pas d'une branche non mergée, et l'ADR du provider peut citer les mesures du premier run. Point à décider dans (b) : un repli `local` → cloud est-il interdit (ma reco) ou autorisé ?

**Q4. `/learn` : il n'existe pas. On le conçoit dans ce programme, ou C se limite à CLAUDE.md + ADR + briefs ?**
*Reco* : **exclure `/learn` des séries initiales** (C = CLAUDE.md + ADR + brief), et en faire un levier mesuré plus tard, sinon on mesure un outil en cours de conception.

**Q5. Température et seed côté frontier.**
Anthropic Opus 5.5 / Sonnet 5.5 rejettent les paramètres d'échantillonnage. Options : (a) accepter que la série frontier ne soit pas épinglée et compenser par k plus grand ; (b) prendre comme « frontier » un modèle qui accepte température et seed (par exemple `gpt-oss-120b` sur Groq), en gardant Anthropic pour une série séparée.
*Reco* : **(b) pour la prédiction 1** (varier M à plateforme fixe dans la famille gpt-oss : 20b local ↔ 120b Groq), et **(a) pour la prédiction 2**, avec la variance rapportée explicitement.

**Q6. Corpus : cloner `fullstack-pilot`, `repo-orchestrator` et `gitops-homelab` ?**
Les tâches « bug multi-services » viendront probablement de là. Cloner des repos publics à toi, en lecture : je le fais seulement avec ton accord, et dans quel répertoire (`~/dev` ?).

**Q7. Le format de tâche impose-t-il les limites d'ADL ?**
ADL limite à six fichiers et 16 000 caractères par fichier, et l'auto-fix à cinq fichiers de 8 000 caractères (ADR-0003, `autofix_core.mjs`). Un bug multi-services peut les dépasser.
*Reco* : **choisir des tâches qui tiennent dans ces limites**. Sinon, V-on bloque mécaniquement et on mesure la portée, pas la fiabilité. À noter comme biais de sélection du corpus.

**Q8. Isolation du runtime pendant une série.**
Le serveur MCP `local-llm` de Claude Code partage le même Ollama. Faut-il arrêter la délégation (retirer temporairement le MCP, ou utiliser un second Ollama sur un autre port) pendant une série ?
*Reco* : **un second service Ollama dédié au bench, sur un autre port**, avec le même répertoire de modèles. Ça demande un ajout dans `mac-llm-stack` (nouvelle cible Make et nouveau plist), donc un changement à valider.

**Q9. Installer `mlx-lm` ?**
Ce n'est nécessaire que pour une série MLX. *Reco* : **pas en phase 0b** (une seule série Ollama), seulement quand on comparera les runtimes.

**Q10. Quel seuil pour relire P3 de l'ADR-0004 ?**
L'ADR-0005 fixe T = 4 pour une différence entre deux cellules, et annonçait que P3 (moyenne +3,5) deviendrait non concluante. Mais P3 est la moyenne de deux différences sur quatre cellules : son seuil calculé serait 3, et P3 resterait soutenue.
*Reco* : **appliquer la règle telle qu'écrite (T = 4, P3 non concluante)** dans l'amendement de l'ADR-0004, et noter le seuil de 3 comme lecture alternative. Changer la règle après avoir vu les données la rendrait plus favorable à une prédiction déjà connue. Corriger l'ADR-0005 pour les prochaines études : une moyenne de m différences a son propre seuil.
*Décision (2026-12-04)* : **règle telle qu'écrite**, P3 non concluante (amendements du 2026-12-04 aux ADR-0004 et ADR-0005).

---

## 8. Proposition de périmètre pour la phase 0b (si Q1 à Q3 sont validées selon mes recos)

| Étape 0b | Dépend de | Fichiers touchés hors `harness-bench` |
|---|---|---|
| Repo + ADR-0001 | Q2 | aucun |
| Runner minimal : pilote externe qui importe les fonctions pures d'ADL | Q1 | aucun (import en lecture d'un checkout d'ADL épinglé par SHA) |
| Métriques | — | aucun |
| Corpus de dix tâches | Q6, Q7 | aucun (les tâches sont extraites dans `harness-bench`) |
| Provider `local` dans ADL | Q3 | branche `feat/<n>-local-provider` d'ADL : `scripts/lib/local_client.mjs`, `config.mjs`, `llm_client.mjs`, `config/models.yaml`, tests, plus un ADR dans `docs/adr/`. **Diff montré avant écriture** dans `docs/` |
| Premier run (tout on, `qwen3:14b` ou Qwen3-Coder-30B-A3B, dix tâches) | modèle choisi, appel test de `/v1` (`seed`, coupure du thinking) | aucun |

Vérification à faire avant la phase 0b, sans rien modifier : un appel `POST /v1/chat/completions` avec `response_format: json_object`, `seed` et le thinking coupé, pour vérifier les hypothèses du §2.
