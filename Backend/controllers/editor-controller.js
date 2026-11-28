import { error, validateCode } from '../http.js';
import { challengeDetailView, challengeSummaryView } from '../views/api-view.js';

export function createEditorController(game) {
  return {
    async requireRoundStarted(_req, res, next) {
      if ((await game.currentRound()).status === 'scheduled') {
        return error(res, 403, 'round_not_running', 'Questions open when the round starts.');
      }
      next();
    },

    async list({ team }, res) {
      const solved = await game.solvedChallenges(team);
      return res.json(game.challenges.map(challenge =>
        challengeSummaryView(challenge, { language: team.language, solved: solved.has(challenge.id) })));
    },

    loadChallenge(req, res, next) {
      req.challenge = game.findChallenge(req.params.id);
      if (!req.challenge) return error(res, 404, 'not_found', 'Challenge not found.');
      next();
    },

    async detail({ team, challenge }, res) {
      const solved = await game.solvedChallenges(team);
      return res.json(challengeDetailView(challenge, { language: team.language, solved: solved.has(challenge.id) }));
    },

    requireDraftLanguage(req, res, next) {
      if (req.params.language !== req.team.language) {
        return error(res, 400, 'validation_error', 'Use the language your team selected.');
      }
      next();
    },

    async readDraft({ team, challenge }, res) {
      const code = await game.readDraft(team, challenge.id);
      if (code === undefined) return error(res, 404, 'not_found', 'No saved draft.');
      return res.json({ code });
    },

    async saveDraft(req, res) {
      const code = req.body?.code;
      if (!validateCode(res, code)) return;
      await game.saveDraft(req.team, req.challenge.id, code);
      return res.sendStatus(204);
    },

    async deleteDraft({ team, challenge }, res) {
      await game.deleteDraft(team, challenge.id);
      return res.sendStatus(204);
    },
  };
}
