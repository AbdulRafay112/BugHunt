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
    round: async (_req, res) => res.json(await game.currentRound()),
    summary: async ({ team }, res) => res.json(await game.summary(team)),
  };
}
