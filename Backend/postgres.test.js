import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createApp } from './app.js';
import { createJudge0 } from './judge0.js';
import { hashCode } from './models/credentials.js';
import { createJudgingQueue } from './models/judging-queue.js';
import { createPostgresGame } from './models/postgres-game.js';
import { createPool } from './postgres.js';

const database = process.env.TEST_DATABASE_URL;

async function listen(server, t) {
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

test('PostgreSQL receipt, Judge0 protocol, scoring and private responses', { skip: !database }, async t => {
  const admin = createPool(database);
  const schema = 'bughunt_test_' + randomUUID().replaceAll('-', '');
  const url = new URL(database);
  url.searchParams.set('options', '-c search_path=' + schema);
  const pool = createPool(url.href);
  t.after(async () => {
    await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    await admin.end();
  });
  await admin.query('CREATE SCHEMA ' + schema);
  await pool.query(await readFile(new URL('./db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`INSERT INTO bughunt_round VALUES (1, now() - interval '1 minute', now() + interval '1 hour')`);
  await pool.query('INSERT INTO bughunt_team (name, code_hash) VALUES ($1,$2)',
    ['Nova Squad', await hashCode('local-test-unique-code')]);
  await pool.query('INSERT INTO bughunt_challenge VALUES (12,1,$1)', [{
    title: 'Thruster Sum', points: 10, starter: { python: 'print(0)' },
    sampleTests: [{ input: '2 3', expectedOutput: '5' }],
    tests: [{ input: '2 3', expectedOutput: '5' }, { input: '99 1', expectedOutput: '100' }],
  }]);

  const received = [];
  const fakeJudge = createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'POST') {
      let body = '';
      for await (const chunk of req) body += chunk;
      received.push(JSON.parse(body));
      res.end(JSON.stringify({ token: 'case-' + received.length }));
    } else {
      res.end(JSON.stringify({ status: { id: 3 } }));
    }
  });
  const judge = createJudge0({ url: await listen(fakeJudge, t) });
  const api = await listen(createServer(createApp({ game: await createPostgresGame(pool) })), t);
  async function request(path, method, body, token) {
    const response = await fetch(api + '/api' + path, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  }

  const login = await request('/auth/login', 'POST', { teamName: 'Nova Squad', accessCode: 'local-test-unique-code' });
  assert.equal(login.status, 200);
  const { token } = login.body;
  assert.equal((await request('/me/language', 'PUT', { language: 'python' }, token)).status, 200);
  const challenge = await request('/challenges/12', 'GET', null, token);
  assert.deepEqual(challenge.body.sampleTests, [{ input: '2 3', expectedOutput: '5' }]);
  assert.ok(!JSON.stringify(challenge.body).includes('99 1'));

  const body = { language: 'python', challengeId: 12, code: 'print(5)', idempotencyKey: 'same-click' };
  const attempts = await Promise.all([request('/submissions', 'POST', body, token),
    request('/submissions', 'POST', body, token)]);
  assert.deepEqual(attempts.map(a => a.status).sort(), [200, 202]);
  const { submissionId } = attempts[0].body;
  assert.equal(attempts[1].body.submissionId, submissionId);
  assert.equal((await request('/submissions', 'POST', { ...body, idempotencyKey: 'new-click' }, token)).status, 429);

  const queue = createJudgingQueue(pool);
  const [a, b] = await Promise.all([queue.claim(), queue.claim()]);
  const job = a ?? b;
  assert.ok(Boolean(a) !== Boolean(b));
  assert.equal(job.id, submissionId);
  await queue.finish(job, await judge.judge(job));
  assert.equal(received.length, 2);
  assert.ok(received.every(test => test.enable_network === false && test.language_id === 71));

  const rebuilt = await createPostgresGame(pool);
  const team = await rebuilt.teamForToken(token);
  const verdict = await rebuilt.findSubmission(team, String(submissionId));
  assert.equal(verdict.status, 'accepted');
  assert.equal(verdict.pointsAwarded, 10);
  assert.equal((await rebuilt.standings())[0].totalPoints, 10);

  await pool.query(`UPDATE bughunt_submission SET submitted_at = now() - interval '10 seconds' WHERE id = $1`, [submissionId]);
  const retry = await request('/submissions', 'POST', { ...body, idempotencyKey: 'outage' }, token);
  assert.equal(retry.status, 202);
  for (let i = 0; i < 3; i += 1) {
    const claimed = await queue.claim();
    assert.equal(claimed.id, retry.body.submissionId);
    await queue.retry(claimed);
    await pool.query('UPDATE bughunt_submission SET available_at = now() WHERE id = $1', [claimed.id]);
  }
  assert.equal((await rebuilt.findSubmission(team, String(retry.body.submissionId))).status, 'internal_error');
  assert.equal((await rebuilt.summary(team)).wrongSubmissions, 0);
});
