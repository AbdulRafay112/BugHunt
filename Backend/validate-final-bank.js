import { createHash } from 'node:crypto';
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createJudge0 } from './judge0.js';

const [directory] = process.argv.slice(2);
const { JUDGE0_URL, JUDGE0_AUTH_TOKEN } = process.env;
if (!directory || !JUDGE0_URL) throw new Error('Supply a private fixture directory and JUDGE0_URL.');

const [contestText, referenceText] = await Promise.all(['contest.json', 'reference.json']
  .map(name => readFile(join(directory, name), 'utf8')));
const { challenges } = JSON.parse(contestText);
const references = new Map(JSON.parse(referenceText).map(question => [question.id, question]));
const judge = createJudge0({ url: JUDGE0_URL, authToken: JUDGE0_AUTH_TOKEN });
if (!await judge.reachable()) throw new Error('Judge0 is missing a required language.');

const inputHash = createHash('sha256').update(contestText).update(referenceText)
  .update(await readFile(new URL('./judge0.js', import.meta.url))).update(JUDGE0_URL)
  .update(process.env.JUDGE0_COMPILE_ONCE ?? '').digest('hex');
const journal = join(directory, `judge0-${inputHash}.ndjson`);
const saved = await readFile(journal, 'utf8').catch(error => {
  if (error.code === 'ENOENT') return '';
  throw error;
});
const passed = new Set(saved.split('\n').filter(Boolean).map(line => JSON.parse(line).key));
const failures = [];
let checks = 0;

// One lane per language prevents concurrent Java compiles while still using the worker pool.
await Promise.all(['cpp', 'java', 'python'].map(async language => {
  for (const challenge of challenges) {
    const reference = references.get(challenge.id);
    for (const variant of ['fixed', 'starter']) {
      const code = variant === 'fixed' ? reference.fixed[language] : challenge.starter[language];
      for (const [index, test] of challenge.tests.entries()) {
        const { id, starterFails } = reference.expectations[index];
        const key = `${language}:${reference.questionId}:${variant}:${id}`;
        checks += 1;
        if (passed.has(key)) continue;
        const expected = variant === 'starter' && starterFails ? 'wrong_answer' : 'accepted';
        const actual = await verdict({ language, code, content: { tests: [test] } });
        if (actual !== expected) {
          failures.push({ key, expected, actual });
          console.error(`${key} expected ${expected}, got ${actual}`);
          continue;
        }
        await appendFile(journal, JSON.stringify({ key }) + '\n');
        passed.add(key);
      }
    }
    console.log(`${language} ${reference.questionId} checked (${passed.size} passed overall)`);
  }
}));
console.log(`Judge0 checks passed: ${passed.size}/${checks}.`);
if (failures.length) process.exitCode = 1;

async function verdict(job) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return (await judge.judge(job)).status;
    } catch (error) {
      if (attempt === 3) return `judge unavailable (${error.message})`;
      await sleep(attempt * 1000);
    }
  }
}
