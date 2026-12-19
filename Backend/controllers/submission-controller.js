import { error, validateCode } from '../http.js';
import { receiptView, submissionView } from '../views/api-view.js';
import { repairLocked, teamFinishedRepairs } from '../models/competition-rules.js';

export function createSubmissionController(game) {
  return {
    async submit({ team, body }, res) {
      const { challengeId, language, code, idempotencyKey } = body ?? {};
      if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128) {
        return error(res, 400, 'validation_error', 'Supply a retry key of 1 to 128 characters.');
      }
      const previous = await game.findRetry(team, idempotencyKey);
      if (previous) return res.json(receiptView(previous));
      const round = await game.currentRound();
      if (round.status !== 'running') return error(res, 403, 'round_not_running', 'The round is not running.');
      const challenge = game.challenges.find(item => item.id === challengeId && (item.roundId ?? 1) === round.roundNo);
      if (!challenge) return error(res, 404, 'not_found', 'Challenge not found.');
      if (challenge.roundId === 2) {
        const solved = await game.solvedChallenges(team);
        if (teamFinishedRepairs(game.challenges, solved)) {
          return error(res, 403, 'round_not_running', 'Your team has completed Round 2.');
        }
        if (repairLocked(game.challenges, solved, challenge)) {
          return error(res, 403, 'sector_locked', 'Finish the previous repair to unlock this sector.');
        }
      }
      if (language !== team.language) return error(res, 400, 'validation_error', 'Use the language your team selected.');
      if (!validateCode(res, code)) return;
      if (!code.trim()) return error(res, 400, 'validation_error', 'Enter code before submitting.');

      const { attempt, duplicate, ended, disqualified, retryAfterSeconds, locked } =
        await game.queueSubmission(team, challenge, code, idempotencyKey);
      if (disqualified) return error(res, 403, 'team_disqualified', 'Your team cannot submit after disqualification.');
      if (ended) return error(res, 403, 'round_not_running', 'The round is not running.');
      if (locked) return error(res, 409, 'answer_locked', 'This answer is being judged or has already been accepted.');
      if (retryAfterSeconds > 0) {
        res.set('Retry-After', String(retryAfterSeconds));
        return error(res, 429, 'rate_limited', 'Wait before submitting again.', { retryAfterSeconds });
      }
      return res.status(duplicate ? 200 : 202).json(receiptView(attempt));
    },

    async history({ team, query }, res) {
      const challenge = game.findChallenge(query.challengeId);
      const round = await game.currentRound();
      const questionRound = challenge?.roundId ?? 1;
      if (!challenge || questionRound > round.roundNo ||
          (questionRound === round.roundNo && ['scheduled', 'intermission'].includes(round.status))) {
        return error(res, 404, 'not_found', 'Challenge not found.');
      }
      return res.json((await game.submissionHistory(team, challenge.id)).map(submissionView));
    },

    async detail({ team, params }, res) {
      const attempt = await game.findSubmission(team, params.id);
      if (!attempt) return error(res, 404, 'not_found', 'Submission not found.');
      return res.json(submissionView(attempt));
    },
  };
}
