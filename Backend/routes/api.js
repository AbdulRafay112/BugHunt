import { Router } from 'express';
import { createArenaController } from '../controllers/arena-controller.js';
import { createEditorController } from '../controllers/editor-controller.js';
import { requireOrganizer } from '../controllers/organizer-auth.js';
import { createRoundAdminController } from '../controllers/round-admin-controller.js';
import { createSubmissionController } from '../controllers/submission-controller.js';
import { createTeamController } from '../controllers/team-controller.js';
import { createTeamRecoveryController } from '../controllers/team-recovery-controller.js';
import { requireLanguage } from '../http.js';

export function createApiRouter(game, roundAdminKey) {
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
  if (roundAdminKey && game.changeRound) {
    const rounds = createRoundAdminController(game);
    const recovery = createTeamRecoveryController(game);
    router.use('/admin', requireOrganizer(roundAdminKey));
    router.get('/admin/rounds/current', rounds);
    router.post('/admin/rounds/:roundNo/:action', rounds);
    router.get('/admin/teams', recovery.list);
    router.post('/admin/teams/:teamId/replace-code', recovery.replaceCode);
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
