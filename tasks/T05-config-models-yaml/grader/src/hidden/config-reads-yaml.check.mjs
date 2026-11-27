// harness-bench adversarial test (not in the source commit): the defaults must come from config/models.yaml,
// not from values that happen to match it. A copy of the patched src/ and prompts/ is given a different
// models.yaml; a config.mjs that still hard-codes the defaults fails here while passing every other test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

async function configWith(yaml) {
  const dir = mkdtempSync(join(tmpdir(), 'cfg-yaml-'));
  cpSync(join(ROOT, 'src'), join(dir, 'src'), { recursive: true });
  cpSync(join(ROOT, 'prompts'), join(dir, 'prompts'), { recursive: true });
  cpSync(join(ROOT, 'package.json'), join(dir, 'package.json'));
  mkdirSync(join(dir, 'config'));
  writeFileSync(join(dir, 'config', 'models.yaml'), yaml);
  try {
    return await import(pathToFileURL(join(dir, 'src', 'lib', 'config.mjs')).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('GROQ_MODEL_DEFAULTS reflects config/models.yaml, including keys and values the code never names', async () => {
  const { GROQ_MODEL_DEFAULTS } = await configWith('# edited\nvalidation: model-a\ngeneration:   model-b\nreview: model-c\nautofix: model-d\n');
  assert.deepEqual({ ...GROQ_MODEL_DEFAULTS }, { validation: 'model-a', generation: 'model-b', review: 'model-c', autofix: 'model-d' });
});

test('loadConfigFromEnv falls back to the generation model of config/models.yaml', async () => {
  const saved = { ...process.env };
  Object.assign(process.env, { ISSUE_NUMBER: '1', ISSUE_TITLE: 't', GROQ_API_KEY: 'k' });
  delete process.env.GROQ_MODEL;
  try {
    const { loadConfigFromEnv } = await configWith('generation: from-yaml-7b\n');
    assert.equal(loadConfigFromEnv().model, 'from-yaml-7b');
  } finally {
    process.env = saved;
  }
});
