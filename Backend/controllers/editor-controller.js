import { error, validateCode } from '../http.js';
import { challengeDetailView, challengeSummaryView } from '../views/api-view.js';

export function createEditorController(game) {
  return {
    list({ team }, res) {
      return res.json(game.challenges.map(challenge =>
        challengeSummaryView(challenge, game.challengeProgress(team, challenge.id))));
    },

    loadChallenge(req, res, next) {
      req.challenge = game.findChallenge(req.params.id);
      if (!req.challenge) return error(res, 404, 'not_found', 'Challenge not found.');
      next();
    },

    detail({ team, challenge }, res) {
      return res.json(challengeDetailView(challenge, game.challengeProgress(team, challenge.id)));
    },

    requireDraftLanguage(req, res, next) {
      if (req.params.language !== req.team.language) {
        return error(res, 400, 'validation_error', 'Use the language your team selected.');
      }
      next();
    },

    readDraft({ team, challenge }, res) {
      const code = game.readDraft(team, challenge.id);
      if (code === undefined) return error(res, 404, 'not_found', 'No saved draft.');
      return res.json({ code });
    },

    saveDraft(req, res) {
      const code = req.body?.code;
      if (!validateCode(res, code)) return;
      game.saveDraft(req.team, req.challenge.id, code);
      return res.sendStatus(204);
    },

    deleteDraft({ team, challenge }, res) {
      game.deleteDraft(team, challenge.id);
      return res.sendStatus(204);
    },
  };
}
