import { error, validateCode } from '../http.js';
import { challengeDetailView, challengeSummaryView } from '../views/api-view.js';
import { repairLocked, roundOneOrder } from '../models/competition-rules.js';

export function createEditorController(game) {
  return {
    async requireRoundStarted(req, res, next) {
      req.round = await game.currentRound();
      if (['scheduled', 'intermission'].includes(req.round.status)) {
        return error(res, 403, 'round_not_running', 'Questions open when the round starts.');
      }
      next();
    },

    async list({ team, round }, res) {
      const solved = await game.solvedChallenges(team);
      const challenges = game.challenges.filter(challenge => (challenge.roundId ?? 1) === round.roundNo);
      const ordered = round.roundNo === 1 ? roundOneOrder(challenges, team.id) : challenges;
      return res.json(ordered.map(challenge => challengeSummaryView(challenge, {
        language: team.language, solved: solved.has(challenge.id), locked: repairLocked(challenges, solved, challenge),
      })));
    },

    async loadChallenge(req, res, next) {
      req.challenge = game.findChallenge(req.params.id);
      if (!req.challenge || (req.challenge.roundId ?? 1) !== req.round.roundNo) {
        return error(res, 404, 'not_found', 'Challenge not found.');
      }
      if (req.challenge.roundId === 2) {
        req.solved = await game.solvedChallenges(req.team);
        if (repairLocked(game.challenges, req.solved, req.challenge)) {
          return error(res, 403, 'sector_locked', 'Finish the previous repair to unlock this sector.');
        }
      }
      next();
    },

    async detail({ team, challenge, solved }, res) {
      const completed = solved ?? await game.solvedChallenges(team);
      const display = (challenge.roundId ?? 1) === 1
        ? roundOneOrder(game.challenges.filter(item => (item.roundId ?? 1) === 1), team.id)
          .find(item => item.id === challenge.id)
        : challenge;
      return res.json(challengeDetailView(display, { language: team.language, solved: completed.has(challenge.id) }));
    },

    async requireDraftAccess(req, res, next) {
      if (req.params.language !== req.team.language) {
        return error(res, 400, 'validation_error', 'Use the language your team selected.');
      }
      const answer = await game.lockedAnswer(req.team, req.challenge.id);
      if (answer) {
        if (req.method === 'GET' || req.method === 'HEAD') {
          return res.json({ code: answer.code, status: answer.status, submissionId: answer.id });
        }
        return error(res, 409, 'answer_locked', 'This answer is being judged or has already been accepted.');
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
