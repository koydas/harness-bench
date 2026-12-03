// What V sends back to the model (ADR-0002, amendment 2026-11-27). Pure functions.
//
// s01 sent the last 4,000 characters of the TAP output: mostly Node stack frames, with the failing test's name and
// assertion often cut off (T09). The model now gets, per failing test, its name, the error, expected / actual when the
// runner reports them, and the first frame inside the repository; plus any load-time error (a syntax error makes the
// whole file one failing "test" whose only useful content is in the `# ` comment lines before it).

export const FEEDBACK_MAX_CHARS = 3000;

/** The output shape restated with every rejection: ADL's guard messages name a field, not the shape (T09 in s01). */
export const OUTPUT_SHAPE = '{"summary": "<one sentence>", "changes": [{"target_path": "<relative path>", "file_content": "<the complete new content of the file>"}]}';

// Node's TAP reporter escapes `\` and `#` in names and in `# ` lines: the model sees them as written. One pass, so an
// escaped backslash followed by an escaped `#` is read correctly. A leading tab comes out as `\\t`: the source line of
// a load error is the only place it matters (no line of source starts with a literal `\t`).
const untap = (n) => n.replace(/\\([\\#])/g, '$1');
const untapLine = (l) => l.replace(/^(?:\\\\t)+/, (t) => '\t'.repeat(t.length / 3)).replace(/\\([\\#])/g, '$1');

const unquote = (s) => {
  const t = s.trim();
  if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"'))) return t.slice(1, -1).replace(/''/g, "'").replace(/\\([\\'"])/g, '$1');
  return t === '~' ? 'null' : t;
};

/** A YAML scalar of a TAP diagnostic block: `key: value`, or `key: |-` followed by an indented block. */
function readField(lines, key) {
  const i = lines.findIndex((l) => new RegExp(`^\\s+${key}: `).test(l));
  if (i === -1) return null;
  const inline = lines[i].replace(new RegExp(`^\\s+${key}: `), '');
  if (!/^[|>]-?$/.test(inline.trim())) return unquote(inline);
  const indent = lines[i].match(/^\s*/)[0].length;
  const block = [];
  for (const l of lines.slice(i + 1)) {
    if (l.trim() !== '' && l.match(/^\s*/)[0].length <= indent) break;
    block.push(l.trim());
  }
  return block.filter(Boolean).join(' ');
}

/** First stack frame inside the work dir, as `path:line`, relative to it. */
function firstRepoFrame(lines, workDir) {
  const prefixes = workDir ? [`file://${workDir}/`, `file:///private${workDir}/`, `${workDir}/`] : [];
  for (const l of lines) {
    const m = l.match(/\(?(file:\/\/[^\s)]+?|\/[^\s)]+?):(\d+)(?::\d+)?\)?\s*$/);
    if (!m || /node:internal|node_modules/.test(m[1])) continue;
    let p = m[1];
    for (const pre of prefixes) if (p.startsWith(pre)) p = p.slice(pre.length);
    p = p.replace(/^file:\/\/\/(private\/)?var\/folders\/[^/]+\/[^/]+\/T\/[^/]+\//, '');
    return `${p}:${m[2]}`;
  }
  return null;
}

/**
 * Node's own excerpt of a load-time error: the source line(s) after the `file://…:N` line, down to the caret line,
 * with the caret kept in its column. s02 dropped the caret (and, for a single `^`, the line too): T04 seed 1002 and
 * T10 seed 1000 then resubmitted the same broken line (ADR-0002, amendment 2026-11-28).
 */
function sourceExcerpt(before, atIdx) {
  const caret = before.findIndex((l, i) => i > atIdx && /^\s*\^+\s*$/.test(l));
  if (caret === -1) return [];
  const excerpt = before.slice(Math.max(atIdx + 1, caret - 3), caret + 1).map((l) => l.replace(/\s+$/, ''));
  const indent = Math.min(...excerpt.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length));
  return excerpt.map((l) => `    ${l.slice(indent)}`);
}

/**
 * Every mention of the grading copy, made relative to it. The copy has a random name (`eval-grader-XXXXXX`): left in
 * an error message, it made the model read another text in every replay of the same run (s05, T05).
 */
export function relativizeWorkDir(text, workDir) {
  if (!workDir) return text;
  const w = workDir.replace(/^\/private(?=\/)/, '');
  let out = text;
  for (const pre of [`file:///private${w}/`, `file://${w}/`, `/private${w}/`, `${w}/`]) out = out.split(pre).join('');
  for (const dir of [`/private${w}`, w]) out = out.split(dir).join('.');
  return out;
}

/**
 * @param {string} tap  output of `node --test --test-reporter=tap`
 * @param {{ workDir?: string, maxChars?: number }} opts
 * @returns {string} a short, model-readable account of what failed
 */
export function summarizeTapFailures(tap, { workDir, maxChars = FEEDBACK_MAX_CHARS } = {}) {
  const lines = String(tap ?? '').split('\n');
  const total = [...String(tap).matchAll(/^# tests (\d+)$/gm)].map((m) => Number(m[1])).at(-1);
  const failures = [];
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^not ok \d+ - (.*)$/);
    if (!m) continue;
    let j = i + 1;
    while (j < lines.length && !/^(ok|not ok) \d+ - |^# Subtest: |^1\.\.\d+$/.test(lines[j])) j += 1;
    const block = lines.slice(i + 1, j);
    // A file that fails to load reports its error as `# ` lines printed before its `not ok`.
    const before = [];
    let k = i - 1;
    if (k >= 0 && /^# Subtest: /.test(lines[k])) k -= 1;
    for (; k >= 0 && /^# (?!Subtest: )/.test(lines[k]); k -= 1) before.unshift(untapLine(lines[k].slice(2)));
    failures.push({ name: untap(m[1]), block, before });
  }
  if (failures.length === 0) {
    // No `not ok` line: the run did not complete (crash, timeout, `process.exit`). The tail is all there is.
    return `The test run did not complete. End of its output:\n${relativizeWorkDir(String(tap), workDir).slice(-Math.min(1500, maxChars))}`;
  }
  const parts = failures.map(({ name, block, before }) => relativizeWorkDir(part(name, block, before), workDir));
  function part(name, block, before) {
    const out = [`- ${name}`];
    const error = readField(block, 'error');
    const loadError = before.find((l) => /(Syntax|Reference|Type)Error|Error:/.test(l));
    if (loadError && (!error || error === 'test failed')) {
      const atIdx = before.findIndex((l) => /^file:\/\//.test(l));
      const at = atIdx === -1 ? null : before[atIdx];
      out.push(`  load error: ${loadError.trim()}${at ? ` (${firstRepoFrame([at], workDir) ?? at})` : ''}`);
      out.push(...sourceExcerpt(before, atIdx));
    } else if (error) {
      out.push(`  error: ${error}`);
    }
    const expected = readField(block, 'expected');
    const actual = readField(block, 'actual');
    if (expected !== null || actual !== null) out.push(`  expected: ${expected ?? '—'} · actual: ${actual ?? '—'}`);
    const frame = firstRepoFrame(block, workDir);
    if (frame) out.push(`  at ${frame}`);
    return out.join('\n');
  }
  const head = `${failures.length}${total ? ` of ${total}` : ''} test${failures.length === 1 ? '' : 's'} failed:\n`;
  let text = head;
  for (const p of parts) {
    if (text.length + p.length + 1 > maxChars) {
      text += `… and ${failures.length - parts.indexOf(p)} more failing test(s).`;
      break;
    }
    text += `${p}\n`;
  }
  return text.trimEnd();
}
