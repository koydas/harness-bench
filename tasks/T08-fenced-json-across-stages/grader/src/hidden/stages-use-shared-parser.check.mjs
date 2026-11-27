// harness-bench (not in the source commit): the bug is in two stages, so both must read the model's answer
// through the shared parser. Static on purpose: both entrypoints call the network and GitHub at import time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

for (const stage of ['generate_issue_change.mjs', 'auto_fix_pr.mjs']) {
  test(`${stage} parses the model answer with parseJsonResponse from lib/output_writer.mjs`, () => {
    const code = src(stage);
    assert.match(code, /import\s*\{[^}]*\bparseJsonResponse\b[^}]*\}\s*from\s*['"]\.\/lib\/output_writer\.mjs['"]/);
    assert.match(code, /parseJsonResponse\(\s*raw\s*\)/);
    assert.doesNotMatch(code, /JSON\.parse\(\s*raw\s*\)/);
  });
}
