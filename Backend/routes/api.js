import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { createArenaController } from '../controllers/arena-controller.js';
import { createEditorController } from '../controllers/editor-controller.js';
import { createSubmissionController } from '../controllers/submission-controller.js';
import { createTeamController } from '../controllers/team-controller.js';
import { error, requireLanguage } from '../http.js';
import { createAdminRouter } from './admin.js';

export function createApiRouter(game, adminOptions) {
  const router = Router();
  const team = createTeamController(game);
  const arena = createArenaController(game);
  const editor = createEditorController(game);
  const submissions = createSubmissionController(game);
  const limitTeam = rateLimit({
    windowMs: 60_000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false,
    keyGenerator: req => req.teamCredentials.teamName.toLowerCase(),
    handler: loginRateLimited,
  });

  router.get('/health', arena.health);
  router.get('/public/leaderboard', arena.leaderboard);
  router.get('/public/progress', arena.progress);
  router.post('/auth/login', validateTeamCredentials, async (req, res) => {
    const { teamName, accessCode } = req.teamCredentials;
    const session = await game.login(teamName, accessCode);
    if (session) return team.login(res, session);
    return limitTeam(req, res, () => error(res, 401, 'unauthorized', 'Check your team name and access code.'));
  });
  router.all('/auth/login', (_req, res) => {
    res.set('Allow', 'POST');
    return error(res, 405, 'method_not_allowed', 'Use POST to sign in.');
  });
  router.post('/auth/logout', team.logout);
  router.post('/auth/tab-switch', team.tabSwitch);
  if (game.organizerLogin) {
    router.use('/admin', createAdminRouter(game, adminOptions));
    router.get('/announcements/latest', team.authenticate, async (_req, res) => {
      res.set('Cache-Control', 'no-store');
      return res.json(await game.latestAnnouncement());
    });
  }

  router.use(team.authenticate);
  router.get('/auth/me', team.me);
  router.get('/me', team.me);
  router.put('/me/language', team.selectLanguage);
  router.get('/me/summary', arena.summary);
  router.get('/rounds/current', arena.round);
  router.get('/leaderboard', arena.leaderboard);

  router.get('/challenges', requireLanguage, editor.requireRoundStarted, editor.list);
  router.get('/challenges/:id', requireLanguage, editor.requireRoundStarted, editor.loadChallenge, editor.detail);
  router.route('/drafts/:id/:language')
    .all(requireLanguage, editor.requireRoundStarted, editor.loadChallenge, editor.requireDraftLanguage)
    .get(editor.readDraft)
    .put(editor.saveDraft)
    .delete(editor.deleteDraft);

  router.post('/submissions', requireLanguage, submissions.submit);
  router.get('/submissions', submissions.history);
  router.get('/submissions/:id', submissions.detail);

  return router;
}

function validateTeamCredentials(req, res, next) {
  const { teamName, accessCode } = req.body ?? {};
  if (typeof teamName !== 'string' || teamName.length > 100 || !teamName.trim()) {
    return error(res, 400, 'validation_error', 'Enter a team name of 1 to 100 characters.');
  }
  if (typeof accessCode !== 'string' || !accessCode.trim() || accessCode.length > 256) {
    return error(res, 400, 'validation_error', 'Enter an access code of 1 to 256 characters.');
  }
  req.teamCredentials = { teamName: teamName.trim(), accessCode };
  next();
}

export function loginRateLimited(req, res) {
  const remaining = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000));
  res.set('Retry-After', String(remaining));
  return error(res, 429, 'rate_limited', `Too many attempts. Try again in ${remaining} seconds.`, { retryAfterSeconds: remaining });
}
