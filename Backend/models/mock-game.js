import { randomBytes } from 'node:crypto';
import { challenges, languages } from '../fixtures.js';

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
  const teamTokens = new Map();
  const tabSwitchReports = new Map();
  let nextId = 101;

  function login(teamName, accessCode) {
    if (typeof teamName !== 'string') return;
    const name = teamName.trim().toLowerCase();
    const team = teams.find(candidate =>
      candidate.name.toLowerCase() === name && candidate.accessCode === accessCode);
    if (!team) return;
    if (team.disqualified) return { disqualified: true };
    if (teamTokens.has(team.id)) return { activeSession: true };
    const token = randomBytes(32).toString('base64url');
    tokens.set(token, team);
    teamTokens.set(team.id, token);
    return { token, team };
  }

  function logout(token) {
    const team = tokens.get(token);
    if (!team) return;
    tokens.delete(token);
    teamTokens.delete(team.id);
  }

  function selectLanguage(team, language) {
    if (!languages.includes(language)) return 'invalid';
    if (team.language && team.language !== language) return 'locked';
    team.language = language;
    return 'selected';
  }

  const findChallenge = id => challenges.find(challenge => String(challenge.id) === id);
  const solvedChallenges = team => new Set(team.solves.keys());

  const active = () => now() < endsAt;
  const currentRound = () => ({
    roundNo: 1, status: active() ? 'running' : 'ended',
    startedAt: timestamp(startedAt), endsAt: timestamp(endsAt), serverTime: timestamp(now()),
  });

  function reportTabSwitch(token, roundNo, eventId) {
    const key = `${token}:${eventId}`;
    if (tabSwitchReports.has(key)) return tabSwitchReports.get(key);
    const team = tokens.get(token);
    if (!team) return 'unauthorized';
    if (!active() || roundNo !== 1 || !team.language) return 'inactive';
    if (!team.tabSwitches) {
      team.tabSwitches = 1;
      tabSwitchReports.set(key, 'warned');
      return 'warned';
    }
    team.disqualified = true;
    tabSwitchReports.set(key, 'disqualified');
    logout(token);
    return 'disqualified';
  }

  const progress = () => teams.map(team => ({
    teamId: team.id, teamName: team.name, cleared: team.solves.size, assigned: challenges.length,
  }));
  const summary = team => ({
    assigned: challenges.length, solved: team.solves.size, points: score(team),
    wrongSubmissions: team.attempts.filter(attempt => attempt.status === 'wrong_answer').length,
    tabSwitches: 0, penaltySeconds: 0,
  });

  function standings() {
    let rank = 1;
    const sorted = teams.filter(team => !team.disqualified).map(team => {
      const points = score(team);
      return {
        teamId: team.id,
        teamName: team.name,
        round1Points: points,
        round2Points: 0,
        totalPoints: points,
        challengesSolved: team.solves.size,
        wrongSubmissions: team.attempts.filter(attempt => attempt.status === 'wrong_answer').length,
        repairTimeSeconds: [...team.solves.values()].reduce((sum, solve) =>
          sum + Math.floor((solve.receivedAt - startedAt) / 1000), 0),
      };
    }).sort((a, b) => b.totalPoints - a.totalPoints || a.wrongSubmissions - b.wrongSubmissions);

    return sorted.map((row, index) => {
      const previous = sorted[index - 1];
      if (previous && (previous.totalPoints !== row.totalPoints ||
        previous.wrongSubmissions !== row.wrongSubmissions)) rank = index + 1;
      return { rank, ...row };
    });
  }

  function cooldownSeconds(team) {
    if (team.lastSubmittedAt === undefined) return 0;
    return Math.max(0, Math.ceil((COOLDOWN_MS - (now() - team.lastSubmittedAt)) / 1000));
  }

  function lockedAnswer(team, challengeId) {
    return team.attempts.find(attempt => attempt.challengeId === challengeId &&
      ['queued', 'running', 'accepted'].includes(attempt.status));
  }

  function queueSubmission(team, challenge, code, idempotencyKey) {
    const previous = team.retries.get(idempotencyKey);
    if (previous) return { attempt: previous, duplicate: true };
    const retryAfterSeconds = cooldownSeconds(team);
    if (retryAfterSeconds > 0) return { retryAfterSeconds };
    if (lockedAnswer(team, challenge.id)) return { locked: true };
    const receivedAt = now();
    const challengeId = challenge.id;
    team.lastSubmittedAt = receivedAt;
    const attempt = {
      id: nextId++, challengeId, code, status: 'queued', passedTests: 0, totalTests: 3,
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

    return { attempt };
  }

  return {
    login, logout, reportTabSwitch,
    teamForToken: token => tokens.get(token),
    selectLanguage,
    challenges,
    findChallenge,
    solvedChallenges,
    active,
    currentRound,
    progress,
    summary,
    standings,
    readDraft: (team, id) => team.drafts.get(id),
    saveDraft: (team, id, code) => team.drafts.set(id, code),
    deleteDraft: (team, id) => team.drafts.delete(id),
    findRetry: (team, key) => team.retries.get(key),
    findSubmission: (team, id) => team.attempts.find(attempt => String(attempt.id) === id),
    submissionHistory: (team, challengeId) =>
      team.attempts.filter(attempt => attempt.challengeId === challengeId).reverse(),
    queueSubmission, lockedAnswer,
  };
}
