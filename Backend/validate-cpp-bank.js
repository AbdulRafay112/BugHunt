import { readCppQuestionBank } from './cpp-question-bank.js';
import { createJudge0 } from './judge0.js';

const [directory, mode] = process.argv.slice(2);
if (!directory || (mode && mode !== '--inventory')) {
  throw new Error('Usage: node validate-cpp-bank.js <extracted archive folder> [--inventory]');
}
const problems = await readCppQuestionBank(directory);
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
