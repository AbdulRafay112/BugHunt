import { error } from '../http.js';
import { teamView } from '../views/api-view.js';

const bearerToken = req => req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];

export function createTeamController(game) {
  return {
    async login(req, res) {
      const { teamName, accessCode } = req.body ?? {};
      const session = await game.login(teamName, accessCode);
      if (!session) return error(res, 401, 'unauthorized', 'Check your team name and access code.');
      if (session.activeSession) {
        return error(res, 409, 'team_session_active',
          'Your team is already signed in on another browser or device. Sign out there first, or ask an organizer for help.');
      }
      res.set('Cache-Control', 'no-store');
      return res.json({ token: session.token, team: teamView(session.team) });
    },

    async logout(req, res) {
      const token = bearerToken(req);
      if (!token) return error(res, 401, 'unauthorized', 'Sign in with your team code.');
      await game.logout(token);
      return res.status(204).end();
    },

    async authenticate(req, res, next) {
      const token = bearerToken(req);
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
