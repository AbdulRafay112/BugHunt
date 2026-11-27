import { challenges } from '../fixtures.js';
import { error, requireLanguage, validateCode } from '../http.js';

function getChallenge(req, res, next) {
  req.challenge = challenges.find(challenge => String(challenge.id) === req.params.id);
  if (!req.challenge) return error(res, 404, 'not_found', 'Challenge not found.');
  next();
}

function requireDraftLanguage(req, res, next) {
  if (req.params.language !== req.team.language) {
    return error(res, 400, 'validation_error', 'Use the language your team selected.');
  }
  next();
}

const statusOf = (team, id) => team.solves.has(id) ? 'solved' : 'open';

export function registerEditorRoutes(router) {
  router.get('/challenges', requireLanguage, ({ team }, res) => res.json(challenges.map(challenge => {
    const { id, position, room, title, difficulty, points } = challenge;
    return { id, position, room, title, difficulty, points, status: statusOf(team, id), languages: [team.language] };
  })));
  router.get('/challenges/:id', requireLanguage, getChallenge, ({ team, challenge }, res) => {
    const { id, position, room, title, difficulty, points, story, expectedBehavior, sampleTests, starter } = challenge;
    return res.json({
      id, position, room, title, difficulty, points, story, expectedBehavior, sampleTests,
      status: statusOf(team, id), languages: [{ language: team.language, buggyCode: starter[team.language] }],
    });
  });

  router.route('/drafts/:id/:language')
    .all(requireLanguage, getChallenge, requireDraftLanguage)
    .get(({ team, challenge }, res) => {
      if (!team.drafts.has(challenge.id)) return error(res, 404, 'not_found', 'No saved draft.');
      return res.json({ code: team.drafts.get(challenge.id) });
    })
    .put((req, res) => {
      const code = req.body?.code;
      if (!validateCode(res, code)) return;
      req.team.drafts.set(req.challenge.id, code);
      return res.sendStatus(204);
    })
    .delete(({ team, challenge }, res) => {
      team.drafts.delete(challenge.id);
      return res.sendStatus(204);
    });
}
