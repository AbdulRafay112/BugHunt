const COOLDOWN_MS = 8000;
const ROUND_MS = 60 * 60 * 1000;
const timestamp = ms => new Date(ms).toISOString();

const score = team => [...team.solves.values()].reduce((sum, solve) => sum + solve.points, 0);

export function createMockGame({ now, judgeDelayMs }) {
  const startedAt = now();
  const endsAt = startedAt + ROUND_MS;
  const teams = [
    { id: 1, name: 'Nova Squad', accessCode: 'NOVA-1234' },
    { id: 2, name: 'Orbit Breakers', accessCode: 'ORBIT-5678' },
  ].map(team => ({
    ...team,
    language: null,
    drafts: new Map(),
    attempts: [],
    retries: new Map(),
    solves: new Map(),
  }));
  const tokens = new Map();
  let nextId = 101;

  const active = () => now() < endsAt;
  const currentRound = () => ({
    roundNo: 1, status: active() ? 'running' : 'ended',
    startedAt: timestamp(startedAt), endsAt: timestamp(endsAt), serverTime: timestamp(now()),
  });

  function standings() {
    let rank = 1;
    const sorted = teams.map(team => {
      const points = score(team);
      return {
        teamId: team.id,
        teamName: team.name,
        round1Points: points,
        round2Points: 0,
        totalPoints: points,
        challengesSolved: team.solves.size,
        repairTimeSeconds: [...team.solves.values()].reduce((sum, solve) =>
          sum + Math.floor((solve.receivedAt - startedAt) / 1000), 0),
      };
    }).sort((a, b) => b.totalPoints - a.totalPoints || a.repairTimeSeconds - b.repairTimeSeconds);

    return sorted.map((row, index) => {
      const previous = sorted[index - 1];
      if (previous && (previous.totalPoints !== row.totalPoints ||
        previous.repairTimeSeconds !== row.repairTimeSeconds)) rank = index + 1;
      return { rank, ...row };
    });
  }

  function cooldownSeconds(team) {
    if (team.lastSubmittedAt === undefined) return 0;
    return Math.max(0, Math.ceil((COOLDOWN_MS - (now() - team.lastSubmittedAt)) / 1000));
  }

  function queueSubmission(team, challenge, code, idempotencyKey) {
    const receivedAt = now();
    const challengeId = challenge.id;
    team.lastSubmittedAt = receivedAt;
    const attempt = {
      id: nextId++, challengeId, status: 'queued', passedTests: 0, totalTests: 3,
      message: null, pointsAwarded: 0, submittedAt: timestamp(receivedAt),
    };
    team.attempts.push(attempt);
    team.retries.set(idempotencyKey, attempt);

    // Compare plain text only. Never run submitted code in the backend.
    const accepted = code.replace(/\s/g, '').includes(`a${challenge.mockOperator}b`);
    setTimeout(() => { attempt.status = 'running'; }, Math.floor(judgeDelayMs / 2)).unref();
    setTimeout(() => {
      attempt.status = accepted ? 'accepted' : 'wrong_answer';
      attempt.passedTests = accepted ? 3 : 0;
      if (accepted && !team.solves.has(challengeId)) {
        team.solves.set(challengeId, { points: challenge.points, receivedAt });
        attempt.pointsAwarded = challenge.points;
      }
    }, judgeDelayMs).unref();

    return attempt;
  }

  return { teams, tokens, active, currentRound, score, standings, cooldownSeconds, queueSubmission };
}
