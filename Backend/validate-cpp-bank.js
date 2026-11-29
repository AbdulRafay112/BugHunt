import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createJudge0 } from './judge0.js';

const [directory, mode] = process.argv.slice(2);
if (!directory || (mode && mode !== '--inventory')) {
  throw new Error('Usage: node validate-cpp-bank.js <extracted archive folder> [--inventory]');
}
const ids = [
  ...Array.from({ length: 30 }, (_, index) => 'R1-' + String(index + 1).padStart(2, '0')),
  ...Array.from({ length: 15 }, (_, index) => 'R2-' + String(index + 1).padStart(2, '0')),
];

async function readProblem(id) {
  const root = join(directory, id);
  const testDir = join(root, 'tests');
  const entries = await readdir(testDir);
  const inputs = entries.filter(name => /^\d{2}\.in$/.test(name)).map(name => name.slice(0, -3)).sort();
  const outputs = entries.filter(name => /^\d{2}\.out$/.test(name)).map(name => name.slice(0, -4)).sort();
  assert.deepEqual(outputs, inputs, id + ' has unmatched test files');
  assert.ok(inputs[0] === '00' && inputs.length >= 2, id + ' needs a sample and an additional test');

  const tests = await Promise.all(inputs.map(async name => ({
    input: await readFile(join(testDir, name + '.in'), 'utf8'),
    expectedOutput: await readFile(join(testDir, name + '.out'), 'utf8'),
  })));
  const buggy = await readFile(join(root, 'buggy.cpp'), 'utf8');
  const fixed = await readFile(join(root, 'fixed.cpp'), 'utf8');
  assert.ok(buggy.trim() && fixed.trim(), id + ' has an empty program');
  assert.notEqual(buggy, fixed, id + ' has identical buggy and fixed programs');
  return { id, buggy, fixed, tests };
}

const problems = [];
for (const id of ids) problems.push(await readProblem(id));
const totalTests = problems.reduce((total, problem) => total + problem.tests.length, 0);
console.log('Verified file inventory for ' + problems.length + ' questions and ' + totalTests + ' input/output pairs.');

if (mode !== '--inventory') {
  const { JUDGE0_URL, JUDGE0_AUTH_TOKEN } = process.env;
  if (!JUDGE0_URL) throw new Error('Set JUDGE0_URL to the private Judge0 endpoint.');
  const judge = createJudge0({ url: JUDGE0_URL, authToken: JUDGE0_AUTH_TOKEN });
  const failures = [];
  for (const { id, fixed, buggy, tests } of problems) {
    const job = { language: 'cpp', content: { tests } };
    const reference = await judge.judge({ ...job, code: fixed });
    const starter = await judge.judge({ ...job, code: buggy });
    if (reference.status !== 'accepted' || starter.status === 'accepted' || starter.status === 'compile_error') {
      failures.push(id);
      console.log(id + ': review (fixed ' + reference.status + ', buggy ' + starter.status + ')');
      continue;
    }
    console.log(id + ': fixed passed every test; buggy failed in at least one case');
  }
  console.log((problems.length - failures.length) + '/' + problems.length + ' questions passed verification.');
  if (failures.length) process.exitCode = 1;
}
