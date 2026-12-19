import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import { createApp } from './app.js';
import { createJudge0 } from './judge0.js';
import { hashCode } from './models/credentials.js';
import { createJudgingQueue } from './models/judging-queue.js';
import { createPostgresGame } from './models/postgres-game.js';
import { createPool } from './postgres.js';

const { TEST_DATABASE_URL, JUDGE0_URL, JUDGE0_AUTH_TOKEN } = process.env;
const count = Number(process.env.LOAD_TEAMS ?? 120);
const concurrency = Number(process.env.JUDGE_WORKERS ?? 4);
const javaWorkers = Number(process.env.JUDGE_JAVA_WORKERS ?? 1);
const javaBatchSize = Number(process.env.JUDGE_JAVA_CASES_IN_PARALLEL ?? 1);
const batchSize = Number(process.env.JUDGE_CASES_IN_PARALLEL ?? 2);
const deadlineMs = Number(process.env.LOAD_JUDGE_DEADLINE_MS ?? 120000);
const forcedLanguage = process.env.LOAD_LANGUAGE;
const bankDirectory = process.env.LOAD_BANK_DIR;
const languages = ['python', 'cpp', 'java'];
if (!TEST_DATABASE_URL || !Number.isInteger(count) || count < 1 || count > 200 ||
    !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16 ||
    !Number.isInteger(javaWorkers) || javaWorkers < 1 || javaWorkers > concurrency ||
    !Number.isFinite(deadlineMs) || deadlineMs < 1000 ||
    (forcedLanguage && !languages.includes(forcedLanguage))) {
  throw new Error('Set TEST_DATABASE_URL, LOAD_TEAMS (1–200), JUDGE_WORKERS (1–16), and optionally LOAD_LANGUAGE (python, cpp, or java).');
}
const code = {
  python: 'print(42)',
  cpp: '#include <iostream>\nint main() { std::cout << 42; }',
  java: 'class Main { public static void main(String[] args) { System.out.println(42); } }',
};
const sandbox = 'bughunt_load_' + randomUUID().replaceAll('-', '');
const url = new URL(TEST_DATABASE_URL);
url.searchParams.set('options', '-c search_path=' + sandbox);
const admin = createPool(TEST_DATABASE_URL);
const pool = createPool(url.href);
const measure = async callback => {
  const start = performance.now();
  const result = await callback();
  return { result, ms: performance.now() - start };
};
const p95 = values => Math.round(values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1]);

let server;
let created = false;
try {
  await admin.query('CREATE SCHEMA ' + sandbox);
  created = true;
  await pool.query(await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`INSERT INTO bughunt_round VALUES (1, now() - interval '1 minute', now() + interval '1 hour')`);
  const testCode = randomUUID();
  await pool.query(`
    INSERT INTO bughunt_team (name, code_hash)
    SELECT 'Load Team ' || i, $2 FROM generate_series(1, $1::integer) i`, [count, await hashCode(testCode)]);
  const test = { input: '', expectedOutput: '42' };
  let challenges = [{ id: 12, title: 'Load challenge', points: 10,
    starter: code, fixed: code, tests: [test, test] }];
  if (bankDirectory) {
    if (!JUDGE0_URL) throw new Error('LOAD_BANK_DIR requires a live JUDGE0_URL.');
    const [contest, referenceList] = await Promise.all(['contest.json', 'reference.json']
      .map(async name => JSON.parse(await readFile(join(bankDirectory, name), 'utf8'))));
    const references = new Map(referenceList.map(reference => [reference.id, reference.fixed]));
    challenges = contest.challenges.filter(challenge => (challenge.roundNo ?? 1) === 1)
      .map(challenge => ({ ...challenge, fixed: references.get(challenge.id) }));
    if (!challenges.length || challenges.some(challenge => languages.some(language => !challenge.fixed?.[language]))) {
      throw new Error('The private bank must provide Round 1 questions and reference fixes in all three languages.');
    }
  }
  for (const [index, { id, title, points, starter, tests }] of challenges.entries()) {
    await pool.query('INSERT INTO bughunt_challenge (id, position, content) VALUES ($1,$2,$3)',
      [id, index + 1, { title, points, starter, sampleTests: tests.slice(0, 1), tests }]);
  }

  const app = createApp({ game: await createPostgresGame(pool), limitLogin: true });
  server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function request(path, method, body, token, expectedStatus) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(60000),
    });
    assert.equal(response.status, expectedStatus, method + ' ' + path);
    return response.json();
  }

  const logins = await Promise.all(Array.from({ length: count }, (_, index) => measure(() => request(
    '/auth/login', 'POST', { teamName: 'Load Team ' + (index + 1), accessCode: testCode }, null, 200,
  ))));
  const teams = await Promise.all(logins.map(async ({ result }, index) => {
    const language = forcedLanguage || languages[index % languages.length];
    const challenge = challenges[index % challenges.length];
    await request('/me/language', 'PUT', { language }, result.token, 200);
    return {
      token: result.token,
      points: challenge.points,
      body: { challengeId: challenge.id, language, code: challenge.fixed[language], idempotencyKey: 'load-click' },
    };
  }));
  console.log('Login p95: ' + p95(logins.map(row => row.ms)) + ' ms');

  const burstStarted = performance.now();
  const receipts = await Promise.all(teams.map(({ token, body }) =>
    measure(() => request('/submissions', 'POST', body, token, 202))));
  assert.equal(new Set(receipts.map(row => row.result.submissionId)).size, count);
  const receiptP95 = p95(receipts.map(row => row.ms));
  console.log(count + ' simultaneous submits, receipt p95: ' + receiptP95 + ' ms');
  console.log('All receipts acknowledged in ' + Math.round(performance.now() - burstStarted) + ' ms');
  const first = teams[0];
  const retry = await request('/submissions', 'POST', first.body, first.token, 200);
  assert.equal(retry.submissionId, receipts[0].result.submissionId);

  const queue = createJudgingQueue(pool, { javaWorkers });
  const judge = JUDGE0_URL
    ? createJudge0({ url: JUDGE0_URL, authToken: JUDGE0_AUTH_TOKEN, javaBatchSize, batchSize })
    : { async judge(job) { await sleep(20); return { status: 'accepted', passed: job.content.tests.length }; } };
  const judged = [];
  const judgeTimes = [];
  let retries = 0;
  const judgingStarted = performance.now();
  async function drain() {
    while (performance.now() - judgingStarted < deadlineMs) {
      const job = await queue.claim();
      if (!job) {
        const pending = await pool.query(`
          SELECT 1 FROM bughunt_submission WHERE status IN ('queued', 'running') LIMIT 1`);
        if (!pending.rowCount) return;
        await sleep(350);
        continue;
      }
      try {
        const measurement = await measure(() => judge.judge(job));
        await queue.finish(job, measurement.result);
        judgeTimes.push(measurement.ms);
        judged.push(performance.now() - burstStarted);
      } catch {
        retries += 1;
        await queue.retry(job);
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, drain));
  const { rows } = await pool.query('SELECT status, count(*)::int AS total FROM bughunt_submission GROUP BY status');
  console.log('Verdict counts: ' + JSON.stringify(rows));
  assert.deepEqual(rows, [{ status: 'accepted', total: count }]);
  const { rows: [{ solves }] } = await pool.query('SELECT count(*)::int AS solves FROM bughunt_solve');
  assert.equal(solves, count);
  const leaderboard = await request('/public/leaderboard', 'GET', null, null, 200);
  assert.equal(leaderboard.length, count);
  const expectedPoints = teams.map(team => team.points).sort((a, b) => b - a);
  assert.deepEqual(leaderboard.map(row => row.totalPoints), expectedPoints);
  const median = values => Math.round([...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]);
  console.log(JSON.stringify({ workers: concurrency, javaWorkers, javaBatchSize, batchSize,
    language: forcedLanguage || 'mixed', profile: bankDirectory ? 'private-round-one-bank' : 'sample', retries,
    firstVerdictMs: Math.round(Math.min(...judged)), medianVerdictMs: median(judged),
    lastVerdictMs: Math.round(Math.max(...judged)), medianJudgeMs: median(judgeTimes) }));
  console.log((JUDGE0_URL ? 'Live Judge0' : 'Simulated judge') + ' verdict p95 after burst: ' + p95(judged) + ' ms');
  console.log('Queue drained in ' + Math.round(performance.now() - judgingStarted) + ' ms. All points accounted for.');

  const repeated = await request('/submissions', 'POST', { ...first.body, idempotencyKey: 'fresh-click' }, first.token, 202);
  assert.notEqual(repeated.submissionId, retry.submissionId);
  const repeatedJob = await queue.claim();
  assert.equal(repeatedJob.id, repeated.submissionId);
  const repeatedVerdict = await judge.judge(repeatedJob);
  assert.deepEqual(repeatedVerdict, { status: 'accepted', passed: repeatedJob.content.tests.length });
  await queue.finish(repeatedJob, repeatedVerdict);
  const repeatedResult = await request(`/submissions/${repeated.submissionId}`, 'GET', null, first.token, 200);
  assert.equal(repeatedResult.status, 'accepted');
  assert.equal(repeatedResult.pointsAwarded, 0);
  console.log('Identical source received a new receipt and a fresh verdict with no duplicate points.');
} finally {
  if (server) await new Promise(resolve => server.close(resolve));
  await pool.end();
  if (created) await admin.query('DROP SCHEMA ' + sandbox + ' CASCADE');
  await admin.end();
}
