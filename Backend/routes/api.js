import { Router } from 'express';
import { createArenaController } from '../controllers/arena-controller.js';
import { createEditorController } from '../controllers/editor-controller.js';
import { createSubmissionController } from '../controllers/submission-controller.js';
import { createTeamController } from '../controllers/team-controller.js';
import { requireLanguage } from '../http.js';
import { createAdminRouter } from './admin.js';

export function createApiRouter(game, adminOptions) {
  const router = Router();
  const team = createTeamController(game);
  const arena = createArenaController(game);
  const editor = createEditorController(game);
  const submissions = createSubmissionController(game);

  router.get('/health', arena.health);
  router.get('/public/leaderboard', arena.leaderboard);
  router.get('/public/progress', arena.progress);
  router.post('/auth/login', team.login);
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
