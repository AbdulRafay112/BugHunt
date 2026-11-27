import { error, validateCode } from '../http.js';
import { receiptView, submissionView } from '../views/api-view.js';

export function createSubmissionController(game) {
  return {
    submit({ team, body }, res) {
      const { challengeId, language, code, idempotencyKey } = body ?? {};
      if (typeof idempotencyKey !== 'string' || !idempotencyKey.trim() || idempotencyKey.length > 128) {
        return error(res, 400, 'validation_error', 'Supply a retry key of 1 to 128 characters.');
      }
      const previous = game.findRetry(team, idempotencyKey);
      if (previous) return res.json(receiptView(previous));
      if (!game.active()) return error(res, 403, 'round_not_running', 'The round has ended.');
      const challenge = game.challenges.find(item => item.id === challengeId);
      if (!challenge) return error(res, 404, 'not_found', 'Challenge not found.');
      if (language !== team.language) return error(res, 400, 'validation_error', 'Use the language your team selected.');
      if (!validateCode(res, code)) return;
      if (!code.trim()) return error(res, 400, 'validation_error', 'Enter code before submitting.');

      const retryAfterSeconds = game.cooldownSeconds(team);
      if (retryAfterSeconds > 0) {
        res.set('Retry-After', String(retryAfterSeconds));
        return error(res, 429, 'rate_limited', 'Wait before submitting again.', { retryAfterSeconds });
      }
      const attempt = game.queueSubmission(team, challenge, code, idempotencyKey);
      return res.status(202).json(receiptView(attempt));
    },

    history({ team, query }, res) {
      const challenge = game.findChallenge(query.challengeId);
      if (!challenge) return error(res, 404, 'not_found', 'Challenge not found.');
      return res.json(game.submissionHistory(team, challenge.id).map(submissionView));
    },

    detail({ team, params }, res) {
      const attempt = game.findSubmission(team, params.id);
      if (!attempt) return error(res, 404, 'not_found', 'Submission not found.');
      return res.json(submissionView(attempt));
    },
  };
}
