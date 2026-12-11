import { error } from '../http.js';
import { teamView } from '../views/api-view.js';

const bearerToken = req => req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];

export function createTeamController(game) {
  return {
    async login(req, res) {
      const { teamName, accessCode } = req.teamCredentials;
      const session = await game.login(teamName, accessCode);
      if (!session) return error(res, 401, 'unauthorized', 'Check your team name and access code.');
      if (session.disqualified) {
        return error(res, 403, 'team_disqualified', 'Your team is disqualified. Contact an organizer if you need a review.');
      }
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

    async tabSwitch(req, res) {
      const { roundNo, eventId } = req.body ?? {};
      if (![1, 2].includes(roundNo)) return error(res, 400, 'validation_error', 'Provide a valid round number.');
      if (typeof eventId !== 'string' || !/^[a-f0-9]{32}$/.test(eventId)) {
        return error(res, 400, 'validation_error', 'Provide a valid tab switch event ID.');
      }
      const result = await game.reportTabSwitch(bearerToken(req), roundNo, eventId);
      if (result === 'unauthorized') return error(res, 401, 'unauthorized', 'Sign in with your team code.');
      if (result === 'inactive') return error(res, 409, 'round_not_running', 'This round is not running.');
      return res.json({ status: result, tabSwitches: result === 'warned' ? 1 : 2 });
    },

    async authenticate(req, res, next) {
      const token = bearerToken(req);
      const team = await game.teamForToken(token);
      if (!team) return error(res, 401, 'unauthorized', 'Sign in with your team code.');
      req.team = team;
      next();
    },

    me(req, res) {
      res.set('Cache-Control', 'no-store');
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
