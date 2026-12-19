import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from './app.js';

test('ten distinct Round 2 repairs finish only the team that solved them', async t => {
  const repairs = Array.from({ length: 10 }, (_, i) => ({ id: i + 21, roundId: 2 }));
  const scores = {
    finished: new Set(repairs.map(item => item.id)),
    playing: new Set([1, 2, ...repairs.slice(0, 9).map(item => item.id)]),
  };
  const clock = { roundNo: 2, status: 'running' };
  const game = {
    challenges: [{ id: 1, roundId: 1 }, ...repairs],
    teamForToken: token => ({ id: token, language: 'python' }),
    solvedChallenges: team => scores[team.id],
    currentRound: () => clock,
    findRetry: (_team, key) => key === 'original' ? { id: 41, status: 'accepted' } : null,
    queueSubmission: () => ({ attempt: { id: 42, status: 'queued' } }),
  };
  const server = createApp({ game }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const request = (team, key) => fetch(
    `http://127.0.0.1:${server.address().port}/api/${key ? 'submissions' : 'rounds/current'}`, {
      method: key ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${team}`, 'Content-Type': 'application/json' },
      body: key && JSON.stringify({ challengeId: 30, language: 'python', code: 'print(1)', idempotencyKey: key }),
    });
  assert.deepEqual(await (await request('finished')).json(), { roundNo: 2, status: 'ended', teamCompleted: true });
  assert.equal((await request('finished', 'late')).status, 403);
  assert.equal((await (await request('finished', 'original')).json()).submissionId, 41);
  assert.equal((await request('playing', 'last')).status, 202);
  assert.equal((await (await request('playing')).json()).status, 'running');
  assert.equal(clock.status, 'running');
  clock.status = 'paused';
  assert.equal((await (await request('finished')).json()).teamCompleted, true);
  assert.equal((await (await request('playing')).json()).status, 'paused');
});

test('team login validates input and throttles repeat failures for a normalized team name', async t => {
  const server = createApp().listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const url = `http://127.0.0.1:${server.address().port}/api/auth/login`;
  const login = (teamName, accessCode) => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamName, accessCode }),
  });

  const wrongMethod = await fetch(url);
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.get('Allow'), 'POST');
  assert.equal((await login(' ', 'wrong')).status, 400);
  assert.equal((await login('x'.repeat(101), 'wrong')).status, 400);
  for (let attempt = 0; attempt < 8; attempt++) {
    const failed = await login(attempt % 2 ? ' nova squad ' : 'Nova Squad', 'wrong');
    assert.equal(failed.status, 401);
    assert.equal((await failed.json()).error.message, 'Check your team name and access code.');
  }
  const limited = await login('NOVA SQUAD', 'wrong');
  assert.equal(limited.status, 429);
  const { error } = await limited.json();
  assert.ok(error.retryAfterSeconds > 0);
  assert.equal(limited.headers.get('Retry-After'), String(error.retryAfterSeconds));
  assert.equal((await login('Nova Squad', 'NOVA-1234')).status, 200);
  assert.equal((await login('Nova Squad', 'wrong')).status, 429);
  assert.equal((await login('Nova Squad', 'NOVA-1234')).status, 409);
  assert.equal((await login('Orbit Breakers', 'ORBIT-5678')).status, 200);
});

test('teams select a language before entering and can only use their own drafts and receipts', async t => {
  let time = Date.parse('2027-01-15T04:00:00Z');
  const frontendOrigin = 'http://localhost:5500';
  const server = createApp({ origins: [frontendOrigin], now: () => time, judgeDelayMs: 30 })
    .listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;

  const preflight = await fetch(base + '/me/language', {
    method: 'OPTIONS',
    headers: { Origin: frontendOrigin, 'Access-Control-Request-Method': 'PUT' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), frontendOrigin);
  assert.match(preflight.headers.get('Access-Control-Allow-Headers'), /Authorization/i);

  async function request(path, { method = 'GET', body, token } = {}) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: response.status, data: response.status === 204 ? null : await response.json() };
  }

  async function login(teamName, accessCode) {
    const result = await request('/auth/login', { method: 'POST', body: { teamName, accessCode } });
    assert.equal(result.status, 200);
    return result.data.token;
  }

  let token = await login('Nova Squad', 'NOVA-1234');
  const other = await login('Orbit Breakers', 'ORBIT-5678');
  assert.equal((await request('/health')).data.ok, true);
  assert.equal((await request('/challenges', { token })).data.error.code, 'language_required');

  const select = (language, teamToken = token) => request('/me/language', {
    method: 'PUT', token: teamToken, body: { language },
  });
  assert.equal((await select('python')).status, 200);
  assert.equal((await select('python')).status, 200);
  assert.equal((await select('java')).data.error.code, 'language_already_selected');
  assert.equal((await select('cpp', other)).status, 200);
  const duplicate = await request('/auth/login', {
    method: 'POST', body: { teamName: 'Nova Squad', accessCode: 'NOVA-1234' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.error.code, 'team_session_active');
  assert.equal((await request('/auth/logout', { method: 'POST', token })).status, 204);
  assert.equal((await request('/me', { token })).status, 401);
  token = await login('Nova Squad', 'NOVA-1234');
  assert.equal((await request('/me', { token })).data.language, 'python');
  const teamOrder = (await request('/challenges', { token })).data.map(item => item.id);
  const otherOrder = (await request('/challenges', { token: other })).data.map(item => item.id);
  assert.deepEqual([...teamOrder].sort(), [...otherOrder].sort());
  assert.notDeepEqual(teamOrder, otherOrder);
  assert.deepEqual((await request('/challenges', { token })).data.map(item => item.id), teamOrder);
  const challenge = (await request('/challenges/12', { token })).data;
  assert.equal(challenge.title, 'Thruster Sum');
  assert.equal(challenge.position, teamOrder.indexOf(12) + 1);
  assert.deepEqual(challenge.languages.map(item => item.language), ['python']);

  const code = 'a, b = map(int, input().split())\nprint(a + b)';
  const draft = '/drafts/12/python';
  assert.equal((await request(draft, { method: 'PUT', token, body: { code } })).status, 204);
  assert.equal((await request(draft, { token })).data.code, code);
  assert.equal((await request('/drafts/12/cpp', { token: other })).status, 404);
  assert.equal((await request(draft, { method: 'DELETE', token })).status, 204);
  assert.equal((await request(draft, { token })).status, 404);

  const submit = (key, overrides = {}) => request('/submissions', {
    method: 'POST', token, body: { challengeId: 12, language: 'python', code, idempotencyKey: key, ...overrides },
  });
  assert.equal((await submit('wrong-language', { language: 'cpp' })).status, 400);
  const pair = await Promise.all([submit('first-click'), submit('first-click')]);
  assert.deepEqual(pair.map(result => result.status).sort(), [200, 202]);
  assert.ok(pair.every(result => result.data.submissionId === 101));
  assert.equal((await submit('new-click')).status, 429);
  assert.equal((await request('/submissions/101', { token: other })).status, 404);

  await waitForVerdict(101, 'accepted');
  assert.equal((await request('/public/leaderboard')).data[0].totalPoints, 10);
  assert.equal((await request('/public/progress')).data[0].cleared, 1);
  assert.equal((await request('/challenges/12', { token })).data.status, 'solved');

  time += 8000;
  assert.equal((await submit('changed-answer', { code: 'print(a - b)' })).data.error.code, 'answer_locked');
  assert.equal((await request(draft, { token })).data.code, code);
  assert.equal((await request(draft, { method: 'PUT', token, body: { code: 'print(0)' } })).status, 409);
  assert.equal((await request(draft, { method: 'DELETE', token })).status, 409);
  assert.equal((await request('/submissions?challengeId=12', { token })).data.length, 1);
  assert.equal((await submit('wrong-answer', { challengeId: 11, code: 'print(a - b)' })).status, 202);
  await waitForVerdict(102, 'wrong_answer');
  assert.equal((await request('/me/summary', { token })).data.wrongSubmissions, 1);

  time += 8000;
  assert.equal((await request('/drafts/11/python', { method: 'PUT', token, body: { code } })).status, 204);
  assert.equal((await submit('second-solve', { challengeId: 11 })).status, 202);
  const secondSolve = await waitForVerdict(103, 'accepted');
  assert.equal(secondSolve.pointsAwarded, 10);
  assert.equal((await request('/submissions?challengeId=11', { token })).data.length, 2);
  assert.equal((await submit('second-solve', { challengeId: 11 })).data.submissionId, 103);
  assert.equal((await request('/me/summary', { token })).data.points, 20);

  time += 60 * 60 * 1000;
  assert.equal((await request('/rounds/current', { token })).data.status, 'ended');
  assert.equal((await submit('late')).status, 403);
  assert.equal((await submit('first-click')).data.submissionId, 101);

  async function waitForVerdict(id, expected) {
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      const { data } = await request(`/submissions/${id}`, { token });
      if (!['queued', 'running'].includes(data.status)) {
        assert.equal(data.status, expected);
        return data;
      }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.fail(`Receipt ${id} never reached ${expected}`);
  }
});
