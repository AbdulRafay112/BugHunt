import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const questionIds = [
  ...Array.from({ length: 30 }, (_, index) => 'R1-' + String(index + 1).padStart(2, '0')),
  ...Array.from({ length: 15 }, (_, index) => 'R2-' + String(index + 1).padStart(2, '0')),
];

async function readQuestion(directory, id) {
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

export async function readCppQuestionBank(directory) {
  const questions = [];
  for (const id of questionIds) questions.push(await readQuestion(directory, id));
  return questions;
}
