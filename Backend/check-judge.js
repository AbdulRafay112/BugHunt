import assert from 'node:assert/strict';
import { createJudge0 } from './judge0.js';

const judge = createJudge0({ url: process.env.JUDGE0_URL, authToken: process.env.JUDGE0_AUTH_TOKEN });
const programs = {
  python: 'print(42)',
  cpp: '#include <iostream>\nstatic_assert(__cplusplus == 201703L, "C++17 required");\nint main() { std::cout << 42; }',
  java: 'class Main { public static void main(String[] args) { System.out.println(42); } }',
};
const echoPrograms = {
  python: 'print(input())',
  cpp: '#include <iostream>\n#include <string>\nint main() { std::string line; std::getline(std::cin, line); std::cout << line; }',
  java: 'class Main { public static void main(String[] args) { System.out.println(new java.util.Scanner(System.in).nextLine()); } }',
};
for (const [language, code] of Object.entries(programs)) {
  const job = { language, code, content: { tests: [{ input: '', expectedOutput: '42' }] } };
  assert.equal((await judge.judge(job)).status, 'accepted', language + ' failed the Judge0 smoke test.');
  console.log(language + ': accepted');

  if (process.env.JUDGE0_COMPILE_ONCE === '1') {
    const tests = [{ input: 'first\n', expectedOutput: 'different' }, { input: 'second\n', expectedOutput: 'second' }];
    const echoJob = { language, code: echoPrograms[language], content: { tests } };
    assert.deepEqual(await judge.judge(echoJob), { status: 'wrong_answer', passed: 1 });
    console.log(language + ': used fresh output after an earlier failure');
  }
}
const wrong = { language: 'python', code: programs.python, content: { tests: [{ input: '', expectedOutput: '41' }] } };
assert.equal((await judge.judge(wrong)).status, 'wrong_answer');
console.log('Python wrong answer: correctly rejected');
