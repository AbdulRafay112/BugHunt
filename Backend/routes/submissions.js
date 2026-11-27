import { challenges } from '../fixtures.js';
import { error, requireLanguage, validateCode } from '../http.js';

export function registerSubmissionRoutes(router, { active, queueSubmission, cooldownSeconds }) {
  router.post('/submissions', requireLanguage, (req, res) => {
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

    const retryAfterSeconds = cooldownSeconds(team);
    if (retryAfterSeconds > 0) {
      res.set('Retry-After', String(retryAfterSeconds));
      return error(res, 429, 'rate_limited', 'Wait before submitting again.', { retryAfterSeconds });
    }
    const attempt = queueSubmission(team, challenge, code, idempotencyKey);
    return res.status(202).json({ submissionId: attempt.id, status: attempt.status });
  });

  router.get('/submissions', ({ team, query }, res) => {
    if (!challenges.some(challenge => String(challenge.id) === query.challengeId)) {
      return error(res, 404, 'not_found', 'Challenge not found.');
    }
    return res.json(team.attempts.filter(attempt => String(attempt.challengeId) === query.challengeId).reverse());
  });
  router.get('/submissions/:id', ({ team, params }, res) => {
    const attempt = team.attempts.find(item => String(item.id) === params.id);
    if (!attempt) return error(res, 404, 'not_found', 'Submission not found.');
    return res.json(attempt);
  });
}
