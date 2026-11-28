import { error } from '../http.js';
import { teamView } from '../views/api-view.js';

export function createTeamController(game) {
  return {
    async login(req, res) {
      const { teamName, accessCode } = req.body ?? {};
      const session = await game.login(teamName, accessCode);
      if (!session) return error(res, 401, 'unauthorized', 'Check your team name and access code.');
      return res.json({ token: session.token, team: teamView(session.team) });
    },

    async authenticate(req, res, next) {
      const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      const team = await game.teamForToken(token);
      if (!team) return error(res, 401, 'unauthorized', 'Sign in with your team code.');
      req.team = team;
      next();
    },

    me(req, res) {
      return res.json(teamView(req.team));
    },

    async selectLanguage(req, res) {
      const { language } = req.body ?? {};
      const result = await game.selectLanguage(req.team, language);
      if (result === 'invalid') return error(res, 400, 'validation_error', 'Choose python, cpp or java.');
      if (result === 'locked') {
        return error(res, 409, 'language_already_selected', 'Your team has already confirmed its language.');
      }
      return res.json(teamView(req.team));
    },
  };
}
