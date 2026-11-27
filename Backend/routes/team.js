import { randomUUID } from 'node:crypto';
import { languages } from '../fixtures.js';
import { error } from '../http.js';

const identity = ({ id, name, language }) => ({ id, name, language });

export function registerLogin(router, { teams, tokens }) {
  router.post('/auth/login', (req, res) => {
    const { teamName, accessCode } = req.body ?? {};
    const team = teams.find(candidate => typeof teamName === 'string' &&
      candidate.name.toLowerCase() === teamName.trim().toLowerCase() && candidate.accessCode === accessCode);
    if (!team) return error(res, 401, 'unauthorized', 'Check your team name and access code.');
    const token = randomUUID();
    tokens.set(token, team);
    return res.json({ token, team: identity(team) });
  });
}

export function authenticate({ tokens }) {
  return (req, res, next) => {
    const token = req.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
    const team = tokens.get(token);
    if (!team) return error(res, 401, 'unauthorized', 'Sign in with your team code.');
    req.team = team;
    next();
  };
}

export function registerTeamRoutes(router) {
  router.get('/me', (req, res) => res.json(identity(req.team)));
  router.put('/me/language', (req, res) => {
    const { language } = req.body ?? {};
    if (!languages.includes(language)) return error(res, 400, 'validation_error', 'Choose python, cpp or java.');
    if (req.team.language && req.team.language !== language) {
      return error(res, 409, 'language_already_selected', 'Your team has already confirmed its language.');
    }
    req.team.language = language;
    return res.json(identity(req.team));
  });
}
