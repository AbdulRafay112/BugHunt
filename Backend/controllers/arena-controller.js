import { teamFinishedRepairs } from '../models/competition-rules.js';

export function createArenaController(game) {
  return {
    async health(_req, res) {
      try {
        await game.ready?.();
        return res.json({ ok: true });
      } catch {
        return res.status(503).json({ ok: false });
      }
    },
    leaderboard: async (_req, res) => res.json(await game.standings()),
    progress: async (_req, res) => res.json(await game.progress()),
    async round({ team }, res) {
      const round = await game.currentRound();
      if (round.roundNo === 2 && ['running', 'paused', 'ended'].includes(round.status) &&
          teamFinishedRepairs(game.challenges, await game.solvedChallenges(team))) {
        return res.json({ ...round, status: 'ended', teamCompleted: true });
      }
      return res.json(round);
    },
    summary: async ({ team }, res) => res.json(await game.summary(team)),
  };
}
