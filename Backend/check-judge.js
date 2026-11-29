import assert from 'node:assert/strict';
import { createJudge0 } from './judge0.js';

const judge = createJudge0({ url: process.env.JUDGE0_URL, authToken: process.env.JUDGE0_AUTH_TOKEN });
const programs = {
  python: 'print(42)',
  cpp: '#include <iostream>\nstatic_assert(__cplusplus == 201703L, "C++17 required");\nint main() { std::cout << 42; }',
  java: 'class Main { public static void main(String[] args) { System.out.println(42); } }',
};
for (const [language, code] of Object.entries(programs)) {
  const job = { language, code, content: { tests: [{ input: '', expectedOutput: '42' }] } };
  assert.equal((await judge.judge(job)).status, 'accepted', language + ' failed the Judge0 smoke test.');
  console.log(language + ': accepted');
}
const wrong = { language: 'python', code: programs.python, content: { tests: [{ input: '', expectedOutput: '41' }] } };
assert.equal((await judge.judge(wrong)).status, 'wrong_answer');
console.log('Python wrong answer: correctly rejected');
