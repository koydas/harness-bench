import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeTapFailures, OUTPUT_SHAPE } from '../src/feedback.mjs';
import { feedbackMessage } from '../src/levers.mjs';

const W = '/private/var/folders/x/y/T/eval-grader-ab12';

// Shapes copied from s01 transcripts (T09 seed 1001, T01 seed 1000), paths shortened.
const ASSERTION = `TAP version 13
# Subtest: parsePrRef: bare number and \\#number carry no repo
not ok 1 - parsePrRef: bare number and \\#number carry no repo
  ---
  duration_ms: 0.5
  failureType: 'testCodeFailure'
  error: 'not a PR reference: 42'
  code: 'ERR_TEST_FAILURE'
  stack: |-
    parsePrRef (file://${W}/src/gh-get-pr.mjs:30:9)
    TestContext.<anonymous> (file://${W}/tests/gh-get-pr.test.mjs:20:20)
    Test.run (node:internal/test_runner/test:1402:25)
  ...
# Subtest: ok one
ok 2 - ok one
  ---
  duration_ms: 0.1
  ...
# Subtest: repoFromPrUrl: owner/repo from a PR url, null otherwise
not ok 3 - repoFromPrUrl: owner/repo from a PR url, null otherwise
  ---
  error: |-
    Expected values to be strictly equal:

    null !== 'o/r'

  code: 'ERR_ASSERTION'
  expected: 'o/r'
  actual: ~
  operator: 'strictEqual'
  stack: |-
    TestContext.<anonymous> (file://${W}/tests/gh-get-pr.test.mjs:34:10)
    Test.runInAsyncScope (node:async_hooks:226:14)
  ...
1..3
# tests 3
# pass 1
# fail 2
`;

const LOAD_ERROR = `TAP version 13
# file://${W}/src/token-audit.mjs:118
#     console.log(\`\${a ? 'x' : 'y':}\`);
#                                ^^^^^^^^^
# SyntaxError: Missing } in template expression
#     at compileSourceTextModule (node:internal/modules/esm/utils:355:16)
# Node.js v26.13.0
# Subtest: tests/token-audit.test.mjs
not ok 1 - tests/token-audit.test.mjs
  ---
  exitCode: 1
  error: 'test failed'
  code: 'ERR_TEST_FAILURE'
  ...
1..1
# tests 1
`;

test('a failing assertion gives the test name as written, the error, expected/actual and the first repository frame', () => {
  const s = summarizeTapFailures(ASSERTION, { workDir: W });
  assert.match(s, /^2 of 3 tests failed:/);
  assert.match(s, /- parsePrRef: bare number and #number carry no repo\n  error: not a PR reference: 42\n  at src\/gh-get-pr\.mjs:30/);
  assert.match(s, /- repoFromPrUrl: .*\n  error: Expected values to be strictly equal: null !== 'o\/r'\n  expected: o\/r · actual: null\n  at tests\/gh-get-pr\.test\.mjs:34/);
  assert.doesNotMatch(s, /node:internal|duration_ms|ok one/);
});

test('a file that does not load reports its load error, the file and line, and the offending line', () => {
  const s = summarizeTapFailures(LOAD_ERROR, { workDir: W });
  assert.match(s, /load error: SyntaxError: Missing \} in template expression \(src\/token-audit\.mjs:118\)/);
  assert.match(s, /console\.log/);
  assert.doesNotMatch(s, /error: test failed/);
});

test('a load error keeps Node\'s excerpt, caret in its column, even a single caret (T10 seed 1000 in s02)', () => {
  const tap = [
    'TAP version 13',
    `# file://${W}/src/gh-get-check-runs.mjs:48`,
    "#     if (ref.startsWith('-') || /",
    `# ${' '.repeat(31)}^`,
    '# SyntaxError: Invalid regular expression: missing /',
    `#     at compileSourceTextModule (node:internal/modules/esm/utils:355:16)`,
    '# Subtest: tests/gh-get-check-runs.test.mjs',
    'not ok 1 - tests/gh-get-check-runs.test.mjs',
    '  ---',
    "  error: 'test failed'",
    '  ...',
    '# tests 1',
  ].join('\n');
  const s = summarizeTapFailures(tap, { workDir: W });
  assert.match(s, /\(src\/gh-get-check-runs\.mjs:48\)\n    if \(ref\.startsWith\('-'\) \|\| \/\n {31}\^$/);
});

test('code is shown as the model wrote it: TAP escaping is undone in load errors and quoted values (s01 to s03)', () => {
  const tap = [
    'TAP version 13',
    `# file://${W}/src/a.mjs:21`,
    String.raw`#   return x.replaceAll('\\', '/'); // \#tag`,
    '#                       ^^^^',
    '# SyntaxError: Invalid or unexpected token',
    'not ok 1 - tests/a.test.mjs',
    '  ---',
    "  error: 'test failed'",
    '  ...',
    'not ok 2 - throws',
    '  ---',
    String.raw`  error: 'bad path C:\\dir #1'`,
    '  ...',
    '# tests 2',
  ].join('\n');
  const s = summarizeTapFailures(tap, { workDir: W });
  assert.ok(s.includes(String.raw`    return x.replaceAll('\', '/'); // #tag`), s);
  assert.ok(s.includes(String.raw`error: bad path C:\dir #1`), s);
  assert.ok(!s.includes(String.raw`\\`), s);
});

test('a load error on a tab-indented line keeps its excerpt', () => {
  const tap = [`# file://${W}/src/a.mjs:2`, String.raw`# \\tconst x = 'a`, String.raw`# \\t          ^^`, '# SyntaxError: Invalid or unexpected token', 'not ok 1 - a', '  ---', "  error: 'test failed'", '  ...'].join('\n');
  assert.match(summarizeTapFailures(tap, { workDir: W }), /\n    const x = 'a\n {14}\^\^$/);
});

test('a run with no failing test line falls back to the end of the output', () => {
  assert.match(summarizeTapFailures('TAP version 13\nKilled\n'), /did not complete[\s\S]*Killed/);
});

test('a long list is cut on a whole test, with a count of the rest', () => {
  const many = Array.from({ length: 80 }, (_, i) => `not ok ${i + 1} - case ${i}\n  ---\n  error: '${'x'.repeat(60)}'\n  ...`).join('\n');
  const s = summarizeTapFailures(`${many}\n# tests 80\n`, { maxChars: 1000 });
  assert.ok(s.length <= 1100, String(s.length));
  assert.match(s, /… and \d+ more failing test\(s\)\.$/);
});

test('every feedback turn restates the output shape', () => {
  for (const kind of ['json', 'guard', 'tests']) assert.ok(feedbackMessage(kind, 'detail').endsWith(OUTPUT_SHAPE), kind);
});

test('the random path of the grading copy never reaches the model', () => {
  const tap = [
    '# Subtest: src/tests/config.test.mjs',
    `# Error: ENOENT: no such file or directory, open '${W}/src/config/models.yaml'`,
    '#     at Object.readFileSync (node:fs:441:20)',
    'not ok 1 - src/tests/config.test.mjs',
    '  ---',
    '  error: \'test failed\'',
    '  ...',
    '# tests 1',
  ].join('\n');
  const s = summarizeTapFailures(tap, { workDir: W.replace(/^\/private/, '') });
  assert.match(s, /open 'src\/config\/models\.yaml'/);
  assert.doesNotMatch(s, /eval-grader/);
  assert.doesNotMatch(summarizeTapFailures(`crash in ${W}/src/x.mjs`, { workDir: W }), /eval-grader/);
});
