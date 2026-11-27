export function createArenaController(game) {
  return {
    health: (_req, res) => res.json({ ok: true }),
    leaderboard: (_req, res) => res.json(game.standings()),
    progress: (_req, res) => res.json(game.progress()),
    round: (_req, res) => res.json(game.currentRound()),
    summary: ({ team }, res) => res.json(game.summary(team)),
  };
}
