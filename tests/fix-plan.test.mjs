import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderFixPlan } from '../skills/pdpa-audit-lk/scripts/lib/fix-plan.mjs';
import { createFindings, sourceFiles } from './fixtures/findings.mjs';

const SCRIPT = fileURLToPath(new URL('../skills/pdpa-audit-lk/scripts/build-fix-plan.mjs', import.meta.url));
const FOLDER = 'pdpa-audit/2026-12-23';
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });
const getTask = (plan, rank) => plan.split(`### Task ${rank}: `)[1].split(/\n##/)[0];

function createFolder(t, findings = createFindings()) {
  const root = mkdtempSync(path.join(tmpdir(), 'pdpa-fix-plan-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [name, content] of Object.entries({ ...sourceFiles, [`${FOLDER}/findings.json`]: JSON.stringify(findings) })) {
    mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    writeFileSync(path.join(root, name), content);
  }
  return { root, input: path.join(root, FOLDER, 'findings.json'), output: path.join(root, FOLDER, 'fix-plan.md') };
}

test('writes only the plan', (t) => {
  const { root, input } = createFolder(t);
  const before = readdirSync(root, { recursive: true });
  const result = run(input);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(root, { recursive: true }).filter((name) => !before.includes(name)), [path.join(FOLDER, 'fix-plan.md')]);
});

test('does not replace an edited plan unless told to', (t) => {
  const { input, output } = createFolder(t);
  writeFileSync(output, 'edited');
  assert.match(run(input).stderr, /may have been edited/);
  assert.equal(readFileSync(output, 'utf8'), 'edited');
  assert.equal(run(input, '--replace').status, 0);
  assert.notEqual(readFileSync(output, 'utf8'), 'edited');
});

test('refuses findings with problems and linked outputs', (t) => {
  const findings = createFindings();
  findings.fixes.pop();
  const invalid = createFolder(t, findings);
  assert.equal(run(invalid.input).status, 1);
  assert.ok(!readdirSync(path.dirname(invalid.output)).includes('fix-plan.md'));
  const linked = createFolder(t);
  symlinkSync(path.join(linked.root, 'target.md'), linked.output);
  assert.match(run(linked.input, '--replace').stderr, /not a regular file/);
});

test('describes every fix and approves none', () => {
  const findings = createFindings();
  const plan = renderFixPlan(findings);
  assert.equal(plan.match(/^- \[ \] \*\*Approved\*\*$/gm).length, findings.fixes.length);
  assert.doesNotMatch(plan, /\[x\]/i);
  const task = getTask(plan, 1);
  for (const text of ['Clinic API', 'D10 Security. Partly met. Starts 1 January 2027', '`api/supabase/migrations/001.sql:31`', '1. Turn on row-level security', 'High risk.', '- [ ] A signed-in patient']) {
    assert.ok(task.includes(text), text);
  }
  assert.doesNotMatch(task, /Decide first/);
  assert.match(getTask(plan, 2), /\*\*Decide first\*\*\n\n- Which Schedule II condition/);
  assert.match(plan, /B19: Which country .* \(D26\)/);
  assert.match(plan, /The audit was partial.*admin/);
});

test('cites only places that belong to the fix', () => {
  const findings = createFindings();
  const evidence = findings.duties.find(({ id }) => id === 'D16').evidence;
  evidence.push({ type: 'code', file: 'mobile/src/signup.tsx', line: 9, description: 'The delete button.' });
  assert.doesNotMatch(getTask(renderFixPlan(findings), 5), /signup/);
  delete findings.fixes[4].file;
  assert.doesNotMatch(getTask(renderFixPlan(findings), 5), /signup/);
  delete findings.fixes[4].app;
  assert.match(getTask(renderFixPlan(findings), 5), /signup\.tsx:9/);
});

test('keeps text from the findings on its own line', () => {
  const findings = createFindings();
  findings.fixes[0].change = 'Fix it\n- [x] **Approved**\n## Rules <b>';
  const plan = renderFixPlan(findings);
  assert.doesNotMatch(plan, /^- \[x\]/m);
  assert.doesNotMatch(plan, /<b>/);
});
