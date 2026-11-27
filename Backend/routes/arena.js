import { challenges } from '../fixtures.js';

export function registerPublicArenaRoutes(router, { teams, standings }) {
  router.get('/health', (_req, res) => res.json({ ok: true }));
  router.get('/public/leaderboard', (_req, res) => res.json(standings()));
  router.get('/public/progress', (_req, res) => res.json(teams.map(team => ({
    teamId: team.id, teamName: team.name, cleared: team.solves.size, assigned: challenges.length,
  }))));
}

export function registerArenaRoutes(router, { currentRound, standings, score }) {
  router.get('/rounds/current', (_req, res) => res.json(currentRound()));
  router.get('/me/summary', ({ team }, res) => res.json({
    assigned: challenges.length, solved: team.solves.size, points: score(team),
    wrongSubmissions: team.attempts.filter(attempt => attempt.status === 'wrong_answer').length,
    tabSwitches: 0, penaltySeconds: 0,
  }));
  router.get('/leaderboard', (_req, res) => res.json(standings()));
}
