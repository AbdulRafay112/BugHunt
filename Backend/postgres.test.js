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
import { prepareRounds } from './models/rounds.js';
import { createPool, transaction } from './postgres.js';

const database = process.env.TEST_DATABASE_URL;

test('the last committed repair closes submissions and tab strikes for that team only', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await transaction(pool, prepareRounds);
  await pool.query("INSERT INTO bughunt_round VALUES (1, now() - interval '2 hours', now() - interval '1 hour')");
  await pool.query("UPDATE bughunt_round SET started_at = now() - interval '1 minute', ends_at = now() + interval '1 hour' WHERE id = 2");
  await pool.query(`INSERT INTO bughunt_challenge (id, position, round_id, content)
    SELECT n, n, 2, $1 FROM generate_series(1,10) n`, [{ points: 5, tests: [{}] }]);
  await pool.query(`WITH accepted AS (
    INSERT INTO bughunt_submission (team_id, challenge_id, language, code, retry_key, status, total_tests, submitted_at)
    SELECT 1, n, 'python', 'print(1)', n::text, 'accepted', 1, now() - interval '30 seconds'
    FROM generate_series(1,9) n RETURNING id, challenge_id
  ) INSERT INTO bughunt_solve SELECT 1, challenge_id, id, 5 FROM accepted`);
  const game = await createPostgresGame(pool);
  const { team, token } = await game.login('Nova Squad', 'local-test-unique-code');
  await game.selectLanguage(team, 'python');
  const last = game.findChallenge('10');
  const { attempt } = await game.queueSubmission(team, last, 'print(1)', 'final');
  const queue = createJudgingQueue(pool);
  await queue.finish(await queue.claim(), { status: 'accepted', passed: 1 });
  assert.equal((await game.queueSubmission(team, last, 'print(1)', 'final')).attempt.id, attempt.id);
  assert.equal((await game.queueSubmission(team, last, 'print(1)', 'late')).ended, true);
  assert.equal(await game.reportTabSwitch(token, 2, 'a'.repeat(32)), 'inactive');
  assert.equal((await game.teamForToken(token)).tabSwitches, 0);
  assert.equal((await game.currentRound()).status, 'running');
  const api = requestFrom(await listen(createServer(createApp({ game })), t));
  const { body } = await api('/rounds/current', 'GET', null, token);
  assert.equal(body.status, 'ended');
  assert.equal(body.teamCompleted, true);
});

test('the queue limits concurrent Java jobs and still claims another language', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await pool.query('INSERT INTO bughunt_challenge VALUES (12,1,$1)', [{ points: 10 }]);
  await pool.query(`INSERT INTO bughunt_submission (team_id, challenge_id, language, code, retry_key, total_tests)
    VALUES (1,12,'java','example','java-a',2), (1,12,'java','example','java-b',2),
           (1,12,'python','example','python-a',2)`);
  const queue = createJudgingQueue(pool, { javaWorkers: 1 });
  assert.equal(await queue.claim(['cpp']), undefined);
  const jobs = await Promise.all([queue.claim(), queue.claim()]);
  assert.deepEqual(jobs.map(job => job.language).sort(), ['java', 'python']);
  assert.equal(await queue.claim(), undefined);
  await queue.finish(jobs.find(job => job.language === 'java'), { status: 'wrong_answer', passed: 0 });
  assert.equal((await queue.claim()).language, 'java');
});

test('an expired worker lease is reclaimed, while a stale worker cannot award points', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await pool.query('INSERT INTO bughunt_challenge VALUES (12,1,$1)', [{ points: 10 }]);
  await pool.query(`INSERT INTO bughunt_submission (team_id, challenge_id, language, code, retry_key, total_tests)
    VALUES (1,12,'python','print(42)','recover-lease',1)`);
  const queue = createJudgingQueue(pool, { leaseSeconds: 30 });
  const original = await queue.claim();
  assert.equal(await queue.renew(original), true);
  assert.equal(await queue.claim(), undefined);
  await pool.query("UPDATE bughunt_submission SET lease_until = now() - interval '1 second' WHERE id = $1", [original.id]);
  assert.equal(await queue.renew(original), false);
  const recovered = await queue.claim();
  assert.equal(recovered.id, original.id);
  assert.notEqual(recovered.lease, original.lease);
  await queue.finish(original, { status: 'accepted', passed: 1 });
  assert.equal((await pool.query('SELECT 1 FROM bughunt_solve')).rowCount, 0);
  await queue.finish(recovered, { status: 'accepted', passed: 1 });
  const { rows: [result] } = await pool.query('SELECT status, points_awarded FROM bughunt_submission WHERE id = $1', [original.id]);
  assert.deepEqual(result, { status: 'accepted', points_awarded: 10 });
  assert.equal((await pool.query('SELECT 1 FROM bughunt_solve')).rowCount, 1);
});

async function listen(server, t) {
  server.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

async function isolatedPool(t) {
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
  await pool.query('INSERT INTO bughunt_team (name, code_hash) VALUES ($1,$2)',
    ['Nova Squad', await hashCode('local-test-unique-code')]);
  return pool;
}

function requestFrom(api) {
  return async (path, method, body, token) => {
    const response = await fetch(api + '/api' + path, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: 'Bearer ' + token }),
      },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  };
}

test('PostgreSQL receipt, Judge0 protocol, scoring and private responses', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await pool.query(`INSERT INTO bughunt_round VALUES (1, now() - interval '1 minute', now() + interval '1 hour')`);
  await pool.query('INSERT INTO bughunt_challenge VALUES (12,1,$1),(13,2,$1)', [{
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
  const judge = createJudge0({ url: await listen(fakeJudge, t), compileOnce: false });
  const api = await listen(createServer(createApp({ game: await createPostgresGame(pool) })), t);
  const request = requestFrom(api);

  const login = await request('/auth/login', 'POST', { teamName: 'Nova Squad', accessCode: 'local-test-unique-code' });
  assert.equal(login.status, 200);
  const { token } = login.body;
  assert.equal((await request('/me/language', 'PUT', { language: 'python' }, token)).status, 200);
  const challenge = await request('/challenges/12', 'GET', null, token);
  assert.deepEqual(challenge.body.sampleTests, [{ input: '2 3', expectedOutput: '5' }]);
  assert.ok(!JSON.stringify(challenge.body).includes('99 1'));

  const body = { language: 'python', challengeId: 12, code: 'print(5)', idempotencyKey: 'same-click' };
  const draftPath = '/drafts/12/python';
  assert.equal((await request(draftPath, 'PUT', { code: 'old draft' }, token)).status, 204);
  const attempts = await Promise.all([request('/submissions', 'POST', body, token),
    request('/submissions', 'POST', body, token)]);
  assert.deepEqual(attempts.map(a => a.status).sort(), [200, 202]);
  const { submissionId } = attempts[0].body;
  assert.equal(attempts[1].body.submissionId, submissionId);
  assert.equal((await request('/submissions', 'POST', { ...body, idempotencyKey: 'new-click' }, token)).status, 429);
  assert.deepEqual((await request(draftPath, 'GET', null, token)).body,
    { status: 'queued', submissionId, code: body.code });
  assert.equal((await request(draftPath, 'PUT', { code: 'changed' }, token)).status, 409);
  assert.equal((await request(draftPath, 'DELETE', null, token)).status, 409);
  await pool.query("UPDATE bughunt_submission SET submitted_at = now() - interval '10 seconds' WHERE id = $1", [submissionId]);
  assert.equal((await request('/submissions', 'POST', { ...body, idempotencyKey: 'pending' }, token)).status, 409);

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
  assert.deepEqual((await request(draftPath, 'GET', null, token)).body,
    { status: 'accepted', submissionId, code: body.code });
  assert.equal((await request('/submissions', 'POST', { ...body, idempotencyKey: 'solved' }, token)).status, 409);
  const retry = await request('/submissions', 'POST', { ...body, challengeId: 13, idempotencyKey: 'outage' }, token);
  assert.equal(retry.status, 202);
  for (let i = 0; i < 3; i += 1) {
    const claimed = await queue.claim();
    assert.equal(claimed.id, retry.body.submissionId);
    await queue.retry(claimed);
    await pool.query('UPDATE bughunt_submission SET available_at = now() WHERE id = $1', [claimed.id]);
  }
  assert.equal((await rebuilt.findSubmission(team, String(retry.body.submissionId))).status, 'internal_error');
  assert.equal((await rebuilt.summary(team)).wrongSubmissions, 0);

  const failedReceipt = await rebuilt.findSubmission(team, String(retry.body.submissionId));
  assert.equal(await rebuilt.retryJudgeErrors('test-organizer'), null);
  await pool.query('INSERT INTO bughunt_worker_status VALUES (1, now(), true)');
  await pool.query(`UPDATE bughunt_round SET started_at = now() - interval '2 minutes', ends_at = now() - interval '1 minute' WHERE id = 1`);
  const replays = await Promise.all([rebuilt.retryJudgeErrors('test-organizer'), rebuilt.retryJudgeErrors('test-organizer')]);
  assert.deepEqual(replays.map(result => result.requeued).sort(), [0, 1]);
  const recovered = await queue.claim();
  assert.equal(recovered.id, failedReceipt.id);
  await queue.finish(recovered, await judge.judge(recovered));
  const recoveredReceipt = await rebuilt.findSubmission(team, String(recovered.id));
  assert.equal(recoveredReceipt.status, 'accepted');
  assert.deepEqual(recoveredReceipt.submittedAt, failedReceipt.submittedAt);
  assert.equal((await rebuilt.standings())[0].totalPoints, 20);
  assert.equal((await rebuilt.adminActivity()).filter(event => event.action === 'judge_retry').length, 1);
});

test('Organizers control the round clock and teams can only enter the open round', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await transaction(pool, prepareRounds);
  await pool.query('INSERT INTO bughunt_round (id) VALUES (1)');
  await pool.query(`INSERT INTO bughunt_challenge (id, position, content, round_id)
    VALUES (12, 1, $1, 1), (22, 1, $1, 2), (23, 2, $1, 2)`, [{
    title: 'Example', points: 10, starter: { python: 'print(0)' },
    sampleTests: [], tests: [{ input: '', expectedOutput: '5' }],
  }]);
  const roundAdminKey = randomUUID();
  const game = await createPostgresGame(pool);
  const request = requestFrom(await listen(createServer(createApp({ game, roundAdminKey })), t));
  const { body: { token } } = await request('/auth/login', 'POST',
    { teamName: 'Nova Squad', accessCode: 'local-test-unique-code' });
  await request('/me/language', 'PUT', { language: 'python' }, token);
  const status = () => request('/rounds/current', 'GET', null, token);
  const change = (round, action, data = {}, key = roundAdminKey) =>
    request(`/admin/rounds/${round}/${action}`, 'POST', data, key);
  const list = () => request('/challenges', 'GET', null, token);
  const submission = (challengeId, idempotencyKey) =>
    request('/submissions', 'POST', { challengeId, idempotencyKey, code: 'print(5)', language: 'python' }, token);

  assert.equal((await status()).body.status, 'scheduled');
  assert.equal((await change(1, 'end')).status, 409);
  assert.equal((await list()).status, 403);
  assert.equal((await change(1, 'start', {}, token)).status, 401);
  assert.equal((await change(2, 'start')).status, 409);
  const starts = await Promise.all([change(1, 'start'), change(1, 'start')]);
  assert.ok(starts.every(result => result.status === 200 && result.body.status === 'running'));
  const { startedAt, endsAt } = starts[0].body;
  assert.equal(Date.parse(endsAt) - Date.parse(startedAt), 60 * 60_000);
  assert.equal(starts[1].body.endsAt, endsAt);
  assert.deepEqual((await list()).body.map(question => question.id), [12]);
  assert.equal((await request('/challenges/22', 'GET', null, token)).status, 404);
  assert.equal((await submission(22, 'early-r2')).status, 404);
  const accepted = await submission(12, 'before-break');
  assert.equal(accepted.status, 202);

  assert.equal((await change(1, 'pause')).body.status, 'paused');
  assert.equal((await submission(12, 'paused')).status, 403);
  const rebuilt = await createPostgresGame(pool);
  assert.equal((await rebuilt.currentRound()).status, 'paused');
  await pool.query("UPDATE bughunt_round SET started_at = started_at - interval '2 minutes', paused_at = paused_at - interval '1 minute' WHERE id = 1");
  const resumed = (await change(1, 'resume')).body;
  assert.equal(resumed.status, 'running');
  assert.ok(Date.parse(resumed.endsAt) - Date.parse(endsAt) >= 60_000);
  assert.equal((await change(1, 'extend', { minutes: 5, expectedEndsAt: resumed.endsAt })).status, 200);
  assert.equal((await change(1, 'extend', { minutes: 5, expectedEndsAt: resumed.endsAt })).status, 409);
  assert.equal((await pool.query('SELECT count(*)::int AS actions FROM bughunt_round_action')).rows[0].actions, 4);

  await pool.query(`UPDATE bughunt_round SET started_at = now() - interval '61 minutes',
    ends_at = now() - interval '1 minute' WHERE id = 1`);
  const cooldown = (await status()).body;
  assert.equal(cooldown.status, 'intermission');
  assert.equal(cooldown.roundNo, 2);
  assert.ok(Date.parse(cooldown.intermissionEndsAt) > Date.parse(cooldown.serverTime));
  assert.equal((await list()).status, 403);
  assert.equal((await submission(12, 'after-time')).status, 403);
  assert.equal((await submission(12, 'before-break')).body.submissionId, accepted.body.submissionId);
  assert.equal((await change(2, 'start')).status, 409);
  const queue = createJudgingQueue(pool);
  await queue.finish(await queue.claim(), { status: 'accepted', passed: 1 });

  await pool.query(`UPDATE bughunt_round SET started_at = now() - interval '76 minutes',
    ends_at = now() - interval '16 minutes' WHERE id = 1`);
  assert.equal((await status()).body.status, 'scheduled');
  assert.equal((await change(2, 'start')).body.status, 'running');
  assert.deepEqual((await list()).body.map(({ id, status }) => [id, status]), [[22, 'open'], [23, 'locked']]);
  assert.equal((await request('/challenges/23', 'GET', null, token)).status, 403);
  assert.equal((await submission(23, 'skip-sector')).body.error.code, 'sector_locked');
  assert.equal((await submission(12, 'past-round')).status, 404);
  await pool.query("UPDATE bughunt_submission SET submitted_at = now() - interval '10 seconds'");
  assert.equal((await submission(22, 'round-two')).status, 202);
  await queue.finish(await queue.claim(), { status: 'accepted', passed: 1 });
  assert.deepEqual((await list()).body.map(({ id, status }) => [id, status]), [[22, 'solved'], [23, 'open']]);
  assert.equal((await request('/challenges/23', 'GET', null, token)).status, 200);
  const [standing] = (await request('/public/leaderboard', 'GET')).body;
  assert.equal(standing.round1Points, 10);
  assert.equal(standing.round2Points, 10);
  assert.equal(standing.totalPoints, 20);
  const { rows: [rival] } = await pool.query(
    'INSERT INTO bughunt_team (name, code_hash) VALUES ($1, $2) RETURNING id', ['Tie-break rival', 'fixture']);
  const { rows: [rivalSolve] } = await pool.query(`INSERT INTO bughunt_submission
    (team_id, challenge_id, language, code, retry_key, total_tests, status)
    VALUES ($1, 22, 'python', 'print(5)', 'rival-solve', 1, 'accepted') RETURNING id`, [rival.id]);
  await pool.query('INSERT INTO bughunt_solve VALUES ($1, 22, $2, 20)', [rival.id, rivalSolve.id]);
  await pool.query(`INSERT INTO bughunt_submission
    (team_id, challenge_id, language, code, retry_key, total_tests, status) VALUES
    ($1, 22, 'python', 'print(1)', 'rival-fail', 1, 'wrong_answer'),
    ($1, 22, 'python', 'print(1)', 'rival-internal', 1, 'internal_error')`, [rival.id]);
  const leaderboard = (await request('/public/leaderboard', 'GET')).body;
  assert.deepEqual(leaderboard.map(({ rank, totalPoints, wrongSubmissions }) =>
    [rank, totalPoints, wrongSubmissions]), [[1, 20, 0], [2, 20, 1]]);
  assert.equal((await change(2, 'pause')).body.status, 'paused');
  assert.equal((await change(2, 'end', {}, token)).status, 401);
  assert.equal((await change(2, 'end')).body.status, 'ended');
  assert.equal((await change(2, 'end')).status, 409);
  assert.equal((await status()).body.status, 'ended');
  assert.equal((await submission(22, 'event-over')).status, 403);
  const audit = (await request('/admin/activity', 'GET', null, roundAdminKey)).body;
  assert.ok(audit.some(event => event.action === 'end' && event.roundNo === 2));
});

test('Organizer code replacement revokes only the affected team’s sessions and preserves its work', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await pool.query(`INSERT INTO bughunt_round VALUES (1, now() - interval '1 minute', now() + interval '1 hour')`);
  await pool.query('INSERT INTO bughunt_challenge VALUES (12,1,$1)', [{
    title: 'Example', points: 10, starter: { python: 'print(0)' },
    sampleTests: [], tests: [{ input: '', expectedOutput: '5' }],
  }]);
  await pool.query('INSERT INTO bughunt_team (name, code_hash) VALUES ($1,$2)',
    ['Other Squad', await hashCode('another-team-code')]);
  const roundAdminKey = randomUUID();
  const game = await createPostgresGame(pool);
  const request = requestFrom(await listen(createServer(createApp({ game, roundAdminKey })), t));
  const signIn = (accessCode, teamName = 'Nova Squad') =>
    request('/auth/login', 'POST', { teamName, accessCode });
  const oldCode = 'local-test-unique-code';
  const first = (await signIn(oldCode)).body;
  assert.equal((await signIn(oldCode)).status, 409);
  const other = (await signIn('another-team-code', 'Other Squad')).body;
  await request('/me/language', 'PUT', { language: 'python' }, first.token);
  assert.equal((await request('/drafts/12/python', 'PUT', { code: 'print(5)' }, first.token)).status, 204);
  const receipt = await request('/submissions', 'POST',
    { challengeId: 12, language: 'python', code: 'print(5)', idempotencyKey: 'first-submit' }, first.token);
  assert.equal(receipt.status, 202);
  const queue = createJudgingQueue(pool);
  await queue.finish(await queue.claim(), { status: 'accepted', passed: 1 });
  const path = '/admin/teams/' + first.team.id + '/replace-code';
  const change = { expectedVersion: 1, reason: 'Team reported a lost code' };
  assert.equal((await request('/admin/teams', 'GET', null, first.token)).status, 401);
  assert.equal((await request(path, 'POST', change, first.token)).status, 401);
  const teams = (await request('/admin/teams', 'GET', null, roundAdminKey)).body;
  assert.deepEqual(teams[0], { id: first.team.id, name: 'Nova Squad', language: 'python', codeVersion: 1,
    sessionId: teams[0].sessionId, sessionExpiresAt: teams[0].sessionExpiresAt,
    disqualifiedAt: null, disqualifiedRoundNo: null, tabSwitches: 0, canRestore: false });
  assert.ok(teams[0].sessionId && teams[0].sessionExpiresAt);
  const release = await request('/admin/teams/' + first.team.id + '/release-session', 'POST',
    { sessionId: teams[0].sessionId, reason: 'Team switched devices' }, roundAdminKey);
  assert.equal(release.status, 204);
  assert.equal((await request('/me', 'GET', null, first.token)).status, 401);
  const afterRelease = await signIn(oldCode);
  assert.equal(afterRelease.status, 200);
  assert.equal(afterRelease.body.team.language, 'python');
  assert.equal((await request('/drafts/12/python', 'GET', null, afterRelease.body.token)).body.code, 'print(5)');
  assert.equal((await request('/me/summary', 'GET', null, afterRelease.body.token)).body.points, 10);

  const replacements = await Promise.all([
    request(path, 'POST', change, roundAdminKey),
    request(path, 'POST', change, roundAdminKey),
  ]);
  assert.deepEqual(replacements.map(item => item.status).sort(), [200, 409]);
  const { team, accessCode } = replacements.find(item => item.status === 200).body;
  assert.equal(team.codeVersion, 2);
  assert.equal((await signIn(oldCode)).status, 401);
  assert.equal((await request('/me', 'GET', null, afterRelease.body.token)).status, 401);
  assert.equal((await request('/me', 'GET', null, other.token)).status, 200);
  const restored = await signIn(accessCode);
  assert.equal(restored.status, 200);
  assert.equal(restored.body.team.language, 'python');
  const { token } = restored.body;
  assert.equal((await request('/drafts/12/python', 'GET', null, token)).body.code, 'print(5)');
  assert.equal((await request('/submissions/' + receipt.body.submissionId, 'GET', null, token)).body.status, 'accepted');
  assert.equal((await game.standings())[0].totalPoints, 10);
  const audits = (await pool.query('SELECT team_id, code_version, reason FROM bughunt_team_code_change')).rows;
  assert.deepEqual(audits, [{ team_id: first.team.id, code_version: 2, reason: change.reason }]);

  const firstSwitch = { roundNo: 1, eventId: '1'.repeat(32) };
  const secondSwitch = { roundNo: 1, eventId: '2'.repeat(32) };
  const reportSwitch = (body, session = token) => request('/auth/tab-switch', 'POST', body, session);
  assert.equal((await reportSwitch({ ...firstSwitch, roundNo: 2 })).status, 409);
  await request('/admin/rounds/1/pause', 'POST', {}, roundAdminKey);
  assert.equal((await reportSwitch(firstSwitch)).status, 409);
  await request('/admin/rounds/1/resume', 'POST', {}, roundAdminKey);
  const warning = { status: 'warned', tabSwitches: 1 };
  const deliveries = await Promise.all([reportSwitch(firstSwitch), reportSwitch(firstSwitch)]);
  for (const delivery of deliveries) assert.deepEqual(delivery.body, warning);
  assert.equal((await request('/me', 'GET', null, token)).body.tabSwitches, 1);
  assert.equal((await request('/admin/teams', 'GET', null, roundAdminKey)).body[0].tabSwitches, 1);
  await request('/auth/logout', 'POST', {}, token);
  const warnedSession = await signIn(accessCode);
  assert.equal(warnedSession.body.team.tabSwitches, 1);
  const warnedToken = warnedSession.body.token;
  const verdict = { status: 'disqualified', tabSwitches: 2 };
  const repeatedVerdict = await Promise.all([reportSwitch(secondSwitch, warnedToken), reportSwitch(secondSwitch, warnedToken)]);
  for (const delivery of repeatedVerdict) assert.deepEqual(delivery.body, verdict);
  assert.equal((await request('/me', 'GET', null, warnedToken)).status, 401);
  assert.equal((await request('/me', 'GET', null, token)).status, 401);
  assert.equal((await signIn(accessCode)).body.error.code, 'team_disqualified');
  const disqualified = (await request('/admin/teams', 'GET', null, roundAdminKey)).body[0];
  assert.equal(disqualified.disqualifiedRoundNo, 1);
  assert.ok(disqualified.disqualifiedAt);
  assert.equal(disqualified.canRestore, true);
  assert.equal(disqualified.sessionId, null);
  const replacement = (await request(path, 'POST', { expectedVersion: 2, reason: 'Code rotation' }, roundAdminKey)).body;
  assert.equal((await signIn(replacement.accessCode)).body.error.code, 'team_disqualified');
  assert.ok(!(await game.standings()).some(row => row.teamId === first.team.id));
  assert.equal((await game.summary(first.team)).points, 10);
  const restorePath = `/admin/teams/${first.team.id}/restore`;
  const recovery = { reason: 'Organizer confirmed an accidental tab switch' };
  assert.equal((await request(restorePath, 'POST', recovery, other.token)).status, 401);
  assert.equal((await request(restorePath, 'POST', { reason: ' ' }, roundAdminKey)).status, 400);
  const restorations = await Promise.all([
    request(restorePath, 'POST', recovery, roundAdminKey),
    request(restorePath, 'POST', recovery, roundAdminKey),
  ]);
  assert.deepEqual(restorations.map(result => result.status).sort(), [204, 409]);
  assert.equal((await request('/me', 'GET', null, warnedToken)).status, 401);
  const reentry = await signIn(replacement.accessCode);
  assert.equal(reentry.status, 200);
  assert.equal(reentry.body.team.tabSwitches ?? 0, 0);
  assert.equal((await request('/admin/teams', 'GET', null, roundAdminKey)).body[0].tabSwitches, 0);
  assert.equal(reentry.body.team.language, 'python');
  assert.equal((await request('/drafts/12/python', 'GET', null, reentry.body.token)).body.code, 'print(5)');
  assert.equal((await game.standings()).find(row => row.teamId === first.team.id).totalPoints, 10);
  assert.deepEqual((await reportSwitch(firstSwitch, reentry.body.token)).body, warning);
  assert.equal((await pool.query('SELECT 1 FROM bughunt_tab_switch WHERE cleared_at IS NOT NULL')).rowCount, 2);
  assert.deepEqual((await game.adminActivity()).filter(event => event.action === 'team_restore')
    .map(({ organizer, message }) => ({ organizer, message })), [{ organizer: 'service-key', message: recovery.reason }]);
});

test('organizer sessions protect event controls and attribute recovery and announcements', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await prepareRounds(pool);
  await pool.query('INSERT INTO bughunt_round (id) VALUES (1)');
  await pool.query(`INSERT INTO bughunt_challenge (id, position, content, round_id)
    VALUES (12,1,$1,1), (22,1,$1,2)`, [{ title: 'Example' }]);
  const game = await createPostgresGame(pool);
  const username = 'event-lead';
  const password = 'unique-organizer-test-password';
  await pool.query('INSERT INTO bughunt_organizer VALUES ($1,$2)', [username, await hashCode(password)]);
  const api = await listen(createServer(createApp({ game, secureOrganizerCookie: true })), t);
  async function request(path, { body, cookie, method = body ? 'POST' : 'GET', headers = {} } = {}) {
    const response = await fetch(api + '/api' + path, {
      method, headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(cookie && { Cookie: cookie }), ...headers,
      }, body: body && JSON.stringify(body),
    });
    return { status: response.status, cookie: response.headers.get('Set-Cookie'),
      cache: response.headers.get('Cache-Control'), body: response.status === 204 ? null : await response.json() };
  }
  const browser = { 'X-BugHunt-Admin': '1' };
  assert.equal((await request('/admin/overview')).status, 401);
  assert.equal((await request('/admin/login', { body: { username, password } })).status, 403);
  assert.equal((await request('/admin/login',
    { body: { username, password }, headers: { ...browser, Origin: 'https://elsewhere.example' } })).status, 403);
  assert.equal((await request('/admin/login',
    { body: { username, password: 'wrong' }, headers: browser })).status, 401);
  const login = await request('/admin/login', { body: { username, password }, headers: browser });
  assert.deepEqual(login.body, { username });
  assert.match(login.cookie, /Path=\/api\/admin;.*HttpOnly; Secure; SameSite=Strict/);
  assert.equal(login.cache, 'no-store');
  const cookie = login.cookie.split(';')[0];
  const admin = (path, options) => request('/admin' + path, { cookie, headers: browser, ...options });
  assert.equal((await admin('/me')).body.username, username);
  const overview = (await admin('/overview')).body;
  assert.equal(overview.questions['1'], 1);
  assert.equal(overview.health.worker, 'offline');
  assert.equal(overview.health.judge0, 'unknown');
  await pool.query('INSERT INTO bughunt_worker_status VALUES (1, now(), true)');
  assert.equal((await admin('/overview')).body.health.judge0, 'reachable');
  assert.equal((await admin('/rounds/1/start', { method: 'POST' })).body.status, 'running');
  const ended = await admin('/rounds/1/end', { method: 'POST' });
  assert.equal(ended.status, 200);
  assert.equal(ended.body.status, 'intermission');
  assert.equal(ended.body.roundNo, 2);
  assert.ok(Date.parse(ended.body.intermissionEndsAt) - Date.parse(ended.body.serverTime) >= 899_000);
  assert.equal((await admin('/rounds/2/start', { method: 'POST' })).status, 409);
  const extension = { minutes: 5, expectedEndsAt: ended.body.intermissionEndsAt };
  const additions = await Promise.all([
    admin('/rounds/2/extend-break', { body: extension }),
    admin('/rounds/2/extend-break', { body: extension }),
  ]);
  assert.deepEqual(additions.map(result => result.status).sort(), [200, 409]);
  const extended = additions.find(result => result.status === 200).body;
  assert.equal(Date.parse(extended.intermissionEndsAt) - Date.parse(ended.body.intermissionEndsAt), 300_000);
  assert.equal((await (await createPostgresGame(pool)).currentRound()).intermissionEndsAt.toISOString(),
    extended.intermissionEndsAt);
  const jumped = (await admin('/rounds/2/start', { body: { skipIntermission: true } })).body;
  assert.equal(jumped.status, 'running');
  assert.equal(Date.parse(jumped.endsAt) - Date.parse(jumped.startedAt), 75 * 60_000);
  assert.equal(jumped.intermissionEndsAt, jumped.startedAt);
  assert.equal((await admin('/rounds/2/extend-break', { body: extension })).status, 409);
  assert.equal((await admin('/judge-errors')).body.length, 0);

  const teamOptions = { body: { teamName: 'Nova Squad', accessCode: 'local-test-unique-code' } };
  const first = (await request('/auth/login', teamOptions)).body;
  const firstTeam = (await admin('/teams')).body[0];
  const releasePath = '/teams/' + firstTeam.id + '/release-session';
  const release = { body: { sessionId: firstTeam.sessionId, reason: 'Lost device' } };
  assert.equal((await admin(releasePath, release)).status, 204);
  assert.equal((await request('/me', { headers: { Authorization: 'Bearer ' + first.token } })).status, 401);
  const second = await request('/auth/login', teamOptions);
  assert.equal(second.status, 200);
  assert.equal((await admin(releasePath, release)).status, 409);
  const activeTeam = { Authorization: 'Bearer ' + second.body.token };
  assert.equal((await request('/admin/overview', { headers: activeTeam })).status, 401);
  assert.equal((await request('/announcements/latest')).status, 401);
  assert.equal((await request('/announcements/latest', { headers: activeTeam })).body, null);
  const announcement = await admin('/announcements', { body: { message: 'Judge service recovered.' } });
  assert.equal(announcement.status, 201);
  assert.deepEqual((await request('/announcements/latest', { headers: activeTeam })).body, announcement.body);
  const disqualify = `/teams/${firstTeam.id}/disqualify`;
  assert.equal((await admin(disqualify, { body: { reason: 'Confirmed fair play violation' } })).status, 204);
  assert.equal((await request('/me', { headers: activeTeam })).status, 401);
  assert.equal((await request('/auth/login', teamOptions)).body.error.code, 'team_disqualified');
  assert.equal((await admin(disqualify, { body: { reason: 'Repeated click' } })).status, 409);
  assert.equal((await admin(`/teams/${firstTeam.id}/restore`, { body: { reason: 'Manual disqualification' } })).status, 409);
  const activity = (await admin('/activity')).body;
  assert.deepEqual(new Set(activity.map(item => item.action)),
    new Set(['start', 'end', 'extend-break', 'session_release', 'announcement', 'disqualification']));
  assert.ok(activity.every(item => item.organizer === username));
  const logout = await admin('/logout', { method: 'POST' });
  assert.equal(logout.status, 204);
  assert.match(logout.cookie, /bughunt_organizer=;/);
  assert.equal((await admin('/me')).status, 401);
});

test('upgrades old sessions and allows one concurrent login per team', { skip: !database }, async t => {
  const pool = await isolatedPool(t);
  await pool.query("INSERT INTO bughunt_round VALUES (1, now() - interval '1 minute', now() + interval '1 hour')");
  await pool.query('INSERT INTO bughunt_challenge VALUES (12,1,$1)', [{ title: 'Example' }]);
  await pool.query(`
    INSERT INTO bughunt_session (token_hash, team_id, expires_at) VALUES
    ('older', 1, now() + interval '1 hour'),
    ('newer', 1, now() + interval '2 hours')`);
  const game = await createPostgresGame(pool);
  const { rows } = await pool.query('SELECT token_hash FROM bughunt_session');
  assert.deepEqual(rows, [{ token_hash: 'newer' }]);
  await pool.query("UPDATE bughunt_session SET expires_at = now() - interval '1 minute'");
  const request = requestFrom(await listen(createServer(createApp({ game })), t));
  const login = (accessCode = 'local-test-unique-code') =>
    request('/auth/login', 'POST', { teamName: 'Nova Squad', accessCode });
  const attempts = await Promise.all(Array.from({ length: 6 }, () => login()));
  assert.deepEqual(attempts.map(result => result.status).sort(), [200, 409, 409, 409, 409, 409]);
  const { token } = attempts.find(item => item.status === 200).body;
  assert.equal((await login('invalid-code')).status, 401);
  assert.equal((await request('/me', 'GET', null, token)).status, 200);
  assert.equal((await request('/auth/logout', 'POST', null, token)).status, 204);
  assert.equal((await request('/me', 'GET', null, token)).status, 401);
  const second = await login();
  assert.equal(second.status, 200);
  assert.equal((await request('/auth/logout', 'POST', null, token)).status, 204);
  assert.equal((await request('/me', 'GET', null, second.body.token)).status, 200);
});
