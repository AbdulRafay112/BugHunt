import { randomUUID } from 'node:crypto';
import express from 'express';
import { challenges, languages } from './fixtures.js';

const CODE_LIMIT = 100 * 1024;
const COOLDOWN_MS = 8000;
const ROUND_MS = 60 * 60 * 1000;
const timestamp = ms => new Date(ms).toISOString();

function error(res, status, code, message, details = {}) {
  return res.status(status).json({ error: { code, message, ...details } });
}

export function createApp({ origins = [], now = Date.now, judgeDelayMs = 1200 } = {}) {
  const app = express();
  const startedAt = now();
  const endsAt = startedAt + ROUND_MS;
  const teams = [
    { id: 1, name: 'Nova Squad', accessCode: 'NOVA-1234' },
    { id: 2, name: 'Orbit Breakers', accessCode: 'ORBIT-5678' },
  ].map(team => ({ ...team, language: null, drafts: new Map(), attempts: [], retries: new Map(), solves: new Map() }));
  const tokens = new Map();
  let nextId = 101;

  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('Origin');
    res.vary('Origin');
    if (origin && origins.includes(origin)) {
      res.set({
        'Access-Control-Allow-Origin': origin,
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      });
      if (req.method === 'OPTIONS') return res.sendStatus(204);
    }
    next();
  });
  app.use(express.json({ limit: '640kb' }));

  const identity = ({ id, name, language }) => ({ id, name, language });
  const active = () => now() < endsAt;
  const statusOf = (team, id) => team.solves.has(id) ? 'solved' : 'open';
  const score = team => [...team.solves.values()].reduce((sum, solve) => sum + solve.points, 0);
  function standings() {
    let rank = 1;
    return teams.map(team => ({
      teamId: team.id,
      teamName: team.name,
      round1Points: score(team),
      round2Points: 0,
      totalPoints: score(team),
      challengesSolved: team.solves.size,
      repairTimeSeconds: [...team.solves.values()].reduce((sum, solve) =>
        sum + Math.floor((solve.receivedAt - startedAt) / 1000), 0),
    })).sort((a, b) => b.totalPoints - a.totalPoints || a.repairTimeSeconds - b.repairTimeSeconds)
      .map((row, index, rows) => {
        const previous = rows[index - 1];
        if (previous && (previous.totalPoints !== row.totalPoints ||
          previous.repairTimeSeconds !== row.repairTimeSeconds)) rank = index + 1;
        return { rank, ...row };
      });
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.get('/api/public/leaderboard', (_req, res) => res.json(standings()));
  app.get('/api/public/progress', (_req, res) => res.json(teams.map(team => ({
    teamId: team.id, teamName: team.name, cleared: team.solves.size, assigned: challenges.length,
  }))));
  app.post('/api/auth/login', (req, res) => {
    const { teamName, accessCode } = req.body ?? {};
    const team = teams.find(candidate => typeof teamName === 'string' &&
      candidate.name.toLowerCase() === teamName.trim().toLowerCase() && candidate.accessCode === accessCode);
    if (!team) return error(res, 401, 'unauthorized', 'Check your team name and access code.');
    const token = randomUUID();
    tokens.set(token, team);
    return res.json({ token, team: identity(team) });
  });

  app.use('/api', (req, res, next) => {
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    const team = tokens.get(token);
    if (!team) return error(res, 401, 'unauthorized', 'Sign in with your team code.');
    req.team = team;
    next();
  });

  app.get('/api/me', (req, res) => res.json(identity(req.team)));
  app.put('/api/me/language', (req, res) => {
    const { language } = req.body ?? {};
    if (!languages.includes(language)) return error(res, 400, 'validation_error', 'Choose python, cpp or java.');
    if (req.team.language && req.team.language !== language) {
      return error(res, 409, 'language_already_selected', 'Your team has already confirmed its language.');
    }
    req.team.language = language;
    return res.json(identity(req.team));
  });
  app.get('/api/rounds/current', (_req, res) => res.json({
    roundNo: 1, status: active() ? 'running' : 'ended',
    startedAt: timestamp(startedAt), endsAt: timestamp(endsAt), serverTime: timestamp(now()),
  }));
  app.get('/api/me/summary', ({ team }, res) => res.json({
    assigned: challenges.length, solved: team.solves.size, points: score(team),
    wrongSubmissions: team.attempts.filter(attempt => attempt.status === 'wrong_answer').length,
    tabSwitches: 0, penaltySeconds: 0,
  }));
  app.get('/api/leaderboard', (_req, res) => res.json(standings()));

  function requireLanguage(req, res, next) {
    if (!req.team.language) return error(res, 409, 'language_required', 'Choose a language before entering the arena.');
    next();
  }

  function getChallenge(req, res, next) {
    req.challenge = challenges.find(challenge => String(challenge.id) === req.params.id);
    if (!req.challenge) return error(res, 404, 'not_found', 'Challenge not found.');
    next();
  }

  app.get('/api/challenges', requireLanguage, ({ team }, res) => res.json(challenges.map(challenge => {
    const { id, position, room, title, difficulty, points } = challenge;
    return { id, position, room, title, difficulty, points, status: statusOf(team, id), languages: [team.language] };
  })));
  app.get('/api/challenges/:id', requireLanguage, getChallenge, ({ team, challenge }, res) => {
    const { id, position, room, title, difficulty, points, story, expectedBehavior, sampleTests, starter } = challenge;
    return res.json({
      id, position, room, title, difficulty, points, story, expectedBehavior, sampleTests,
      status: statusOf(team, id), languages: [{ language: team.language, buggyCode: starter[team.language] }],
    });
  });

  function requireDraftLanguage(req, res, next) {
    if (req.params.language !== req.team.language) {
      return error(res, 400, 'validation_error', 'Use the language your team selected.');
    }
    next();
  }

  function validateCode(res, code) {
    if (typeof code !== 'string') {
      error(res, 400, 'validation_error', 'Code must be text.');
      return false;
    }
    if (Buffer.byteLength(code) > CODE_LIMIT) {
      error(res, 413, 'payload_too_large', 'Code must be at most 100 KB.');
      return false;
    }
    return true;
  }

  app.route('/api/drafts/:id/:language')
    .all(requireLanguage, getChallenge, requireDraftLanguage)
    .get(({ team, challenge }, res) => {
      if (!team.drafts.has(challenge.id)) return error(res, 404, 'not_found', 'No saved draft.');
      return res.json({ code: team.drafts.get(challenge.id) });
    })
    .put((req, res) => {
      const code = req.body?.code;
      if (!validateCode(res, code)) return;
      req.team.drafts.set(req.challenge.id, code);
      return res.sendStatus(204);
    })
    .delete(({ team, challenge }, res) => {
      team.drafts.delete(challenge.id);
      return res.sendStatus(204);
    });

  app.post('/api/submissions', requireLanguage, (req, res) => {
    const team = req.team;
    const { challengeId, language, code, idempotencyKey } = req.body ?? {};
    if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128) {
      return error(res, 400, 'validation_error', 'Supply a retry key of 1 to 128 characters.');
    }
    const previous = team.retries.get(idempotencyKey);
    if (previous) return res.json({ submissionId: previous.id, status: previous.status });
    if (!active()) return error(res, 403, 'round_not_running', 'The round has ended.');
    const challenge = challenges.find(item => item.id === challengeId);
    if (!challenge) return error(res, 404, 'not_found', 'Challenge not found.');
    if (language !== team.language) return error(res, 400, 'validation_error', 'Use the language your team selected.');
    if (!validateCode(res, code)) return;
    if (!code.trim()) return error(res, 400, 'validation_error', 'Enter code before submitting.');

    const receivedAt = now();
    const remaining = team.lastSubmittedAt === undefined ? 0 : COOLDOWN_MS - (receivedAt - team.lastSubmittedAt);
    if (remaining > 0) {
      const retryAfterSeconds = Math.ceil(remaining / 1000);
      res.set('Retry-After', String(retryAfterSeconds));
      return error(res, 429, 'rate_limited', 'Wait before submitting again.', { retryAfterSeconds });
    }
    team.lastSubmittedAt = receivedAt;
    const attempt = {
      id: nextId++, challengeId, status: 'queued', passedTests: 0, totalTests: 3,
      message: null, pointsAwarded: 0, submittedAt: timestamp(receivedAt),
    };
    team.attempts.push(attempt);
    team.retries.set(idempotencyKey, attempt);

    // Compare plain text only. Never run submitted code in the backend.
    const accepted = code.replace(/\s/g, '').includes(`a${challenge.mockOperator}b`);
    setTimeout(() => { attempt.status = 'running'; }, Math.floor(judgeDelayMs / 2)).unref();
    setTimeout(() => {
      attempt.status = accepted ? 'accepted' : 'wrong_answer';
      attempt.passedTests = accepted ? 3 : 0;
      if (accepted && !team.solves.has(challengeId)) {
        team.solves.set(challengeId, { points: challenge.points, receivedAt });
        attempt.pointsAwarded = challenge.points;
      }
    }, judgeDelayMs).unref();

    return res.status(202).json({ submissionId: attempt.id, status: attempt.status });
  });

  app.get('/api/submissions', ({ team, query }, res) => {
    if (!challenges.some(challenge => String(challenge.id) === query.challengeId)) {
      return error(res, 404, 'not_found', 'Challenge not found.');
    }
    return res.json(team.attempts.filter(attempt => String(attempt.challengeId) === query.challengeId).reverse());
  });
  app.get('/api/submissions/:id', ({ team, params }, res) => {
    const attempt = team.attempts.find(item => String(item.id) === params.id);
    if (!attempt) return error(res, 404, 'not_found', 'Submission not found.');
    return res.json(attempt);
  });

  app.use((_req, res) => error(res, 404, 'not_found', 'Route not found.'));
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.too.large') return error(res, 413, 'payload_too_large', 'Request body is too large.');
    if (err.type === 'entity.parse.failed') return error(res, 400, 'validation_error', 'Send valid JSON.');
    return error(res, 500, 'server_error', 'Something went wrong.');
  });

  return app;
}
