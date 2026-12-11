import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { error } from '../http.js';
import { requireOrganizer } from '../controllers/organizer-auth.js';
import { createRoundAdminController } from '../controllers/round-admin-controller.js';
import { createTeamRecoveryController } from '../controllers/team-recovery-controller.js';

const cookieName = 'bughunt_organizer';
const sessionToken = req => req.get('Cookie')?.match(/(?:^|;\s*)bughunt_organizer=([A-Za-z0-9_-]{43})(?=;|$)/)?.[1];
const browserWrite = req => !req.get('Origin') && req.get('X-BugHunt-Admin') === '1';

export function createAdminRouter(game, { roundAdminKey, secureOrganizerCookie }) {
  const router = Router();
  const rounds = createRoundAdminController(game);
  const recovery = createTeamRecoveryController(game);
  const keyAuth = roundAdminKey && requireOrganizer(roundAdminKey);
  const cookie = { httpOnly: true, secure: secureOrganizerCookie, sameSite: 'strict', path: '/api/admin' };
  const loginLimit = rateLimit({
    windowMs: 60_000, limit: 15, standardHeaders: 'draft-8', legacyHeaders: false,
    handler: (_req, res) => error(res, 429, 'rate_limited', 'Try signing in again in a minute.'),
  });

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.post('/login', loginLimit, async (req, res) => {
    if (!browserWrite(req)) return error(res, 403, 'forbidden', 'Organizer request header required.');
    const { username, password } = req.body ?? {};
    const session = await game.organizerLogin(username, password);
    if (!session) return error(res, 401, 'unauthorized', 'Check your organizer username and password.');
    await game.organizerLogout(sessionToken(req));
    return res.cookie(cookieName, session.token, { ...cookie, maxAge: 8 * 60 * 60 * 1000 })
      .json({ username: session.username });
  });
  router.post('/logout', async (req, res) => {
    if (!browserWrite(req)) return error(res, 403, 'forbidden', 'Organizer request header required.');
    await game.organizerLogout(sessionToken(req));
    return res.clearCookie(cookieName, cookie).status(204).end();
  });
  router.use(async (req, res, next) => {
    if (keyAuth && req.get('Authorization')) {
      return keyAuth(req, res, () => {
        req.organizer = 'service-key';
        next();
      });
    }
    if (req.method !== 'GET' && !browserWrite(req)) {
      return error(res, 403, 'forbidden', 'Organizer request header required.');
    }
    const username = await game.organizerForSession(sessionToken(req));
    if (!username) return error(res, 401, 'unauthorized', 'Organizer sign-in required.');
    req.organizer = username;
    next();
  });

  router.get('/me', (req, res) => res.json({ username: req.organizer }));
  router.get('/rounds/current', rounds);
  router.post('/rounds/:roundNo/:action', rounds);
  router.get('/teams', recovery.list);
  router.post('/teams/:teamId/replace-code', recovery.replaceCode);
  router.post('/teams/:teamId/release-session', recovery.releaseSession);
  router.post('/teams/:teamId/disqualify', recovery.disqualify);
  router.post('/teams/:teamId/restore', recovery.restore);
  router.get('/activity', async (_req, res) => res.json(await game.adminActivity()));
  router.get('/judge-errors', async (_req, res) => res.json(await game.recentJudgeErrors()));
  router.post('/judge-errors/retry', async (req, res) => {
    const result = await game.retryJudgeErrors(req.organizer);
    if (!result) return error(res, 409, 'judge_unavailable', 'Wait for the worker and Judge0 to reconnect before retrying.');
    return res.json(result);
  });
  router.get('/overview', async (_req, res) => {
    const [overview, round] = await Promise.all([game.adminOverview(), game.currentRound()]);
    const { workerLastSeenAt, judgeReachable, ...stats } = overview;
    const workerOnline = workerLastSeenAt && round.serverTime.getTime() - workerLastSeenAt.getTime() < 30_000;
    return res.json({
      round, ...stats,
      health: { api: 'ok', database: 'ok', worker: workerOnline ? 'online' : 'offline',
        judge0: workerOnline ? judgeReachable ? 'reachable' : 'unreachable' : 'unknown', workerLastSeenAt },
    });
  });
  router.post('/announcements', async (req, res) => {
    const { message } = req.body ?? {};
    if (typeof message !== 'string' || !message.trim() || message.length > 500) {
      return error(res, 400, 'validation_error', 'Enter an announcement of up to 500 characters.');
    }
    return res.status(201).json(await game.addAnnouncement(message.trim(), req.organizer));
  });
  return router;
}
