import { randomBytes } from 'node:crypto';
import { languages } from '../fixtures.js';
import { transaction } from '../postgres.js';
import { hashCode, tokenHash, verifyCode } from './credentials.js';

const verdictColumns = `id, challenge_id AS "challengeId", status, passed_tests AS "passedTests",
  total_tests AS "totalTests", NULL AS message, points_awarded AS "pointsAwarded",
  submitted_at AS "submittedAt"`;

export async function createPostgresGame(pool) {
  const catalogue = await pool.query('SELECT id, position, content FROM bughunt_challenge ORDER BY position');
  const challenges = catalogue.rows.map(({ id, position, content }) => ({ ...content, id, position }));
  const dummyHash = await hashCode(randomBytes(32).toString('hex'));
  if (!challenges.length) throw new Error('Run the competition setup command before starting the API.');

  async function currentRound() {
    const { rows: [round] } = await pool.query(`
      SELECT started_at, ends_at, clock_timestamp() AS now FROM bughunt_round WHERE id = 1`);
    if (!round) throw new Error('Competition round is missing.');
    const status = round.now < round.started_at ? 'scheduled' : round.now < round.ends_at ? 'running' : 'ended';
    return { roundNo: 1, status, startedAt: round.started_at, endsAt: round.ends_at, serverTime: round.now };
  }

  await currentRound();

  async function login(teamName, accessCode) {
    if (typeof teamName !== 'string' || typeof accessCode !== 'string' ||
        teamName.length > 100 || accessCode.length > 256) return;
    const { rows: [team] } = await pool.query(
      'SELECT id, name, language, code_hash FROM bughunt_team WHERE lower(name) = lower($1)', [teamName.trim()]);
    if (!await verifyCode(accessCode, team?.code_hash ?? dummyHash) || !team) return;
    const token = randomBytes(32).toString('base64url');
    await pool.query(`INSERT INTO bughunt_session VALUES ($1, $2, now() + interval '12 hours')`,
      [tokenHash(token), team.id]);
    return { token, team };
  }

  async function teamForToken(token) {
    if (!token || token.length !== 43) return;
    const { rows: [team] } = await pool.query(`
      SELECT t.id, t.name, t.language FROM bughunt_session s JOIN bughunt_team t ON t.id = s.team_id
      WHERE s.token_hash = $1 AND s.expires_at > now()`, [tokenHash(token)]);
    return team;
  }

  async function selectLanguage(team, language) {
    if (!languages.includes(language)) return 'invalid';
    const { rowCount } = await pool.query(`
      UPDATE bughunt_team SET language = $2 WHERE id = $1 AND (language IS NULL OR language = $2)`,
      [team.id, language]);
    if (!rowCount) return 'locked';
    team.language = language;
    return 'selected';
  }

  async function solvedChallenges(team) {
    const { rows } = await pool.query('SELECT challenge_id FROM bughunt_solve WHERE team_id = $1', [team.id]);
    return new Set(rows.map(row => row.challenge_id));
  }

  async function findRetry(team, key) {
    const { rows: [attempt] } = await pool.query(
      'SELECT id, status FROM bughunt_submission WHERE team_id = $1 AND retry_key = $2', [team.id, key]);
    return attempt;
  }

  function queueSubmission(team, challenge, code, retryKey) {
    return transaction(pool, async client => {
      await client.query('SELECT id FROM bughunt_team WHERE id = $1 FOR UPDATE', [team.id]);
      const { rows: [previous] } = await client.query(
        'SELECT id, status FROM bughunt_submission WHERE team_id = $1 AND retry_key = $2', [team.id, retryKey]);
      if (previous) return { attempt: previous, duplicate: true };
      const { rows: [state] } = await client.query(`
        SELECT now_at >= r.started_at AND now_at < r.ends_at AS active,
          last.ceil_delay AS delay, now_at
        FROM bughunt_round r CROSS JOIN (SELECT clock_timestamp() AS now_at) clock
        CROSS JOIN LATERAL (
          SELECT ceil(extract(epoch FROM (max(submitted_at) + interval '8 seconds' - now_at)))::int AS ceil_delay
          FROM bughunt_submission WHERE team_id = $1
        ) last WHERE r.id = 1`, [team.id]);
      if (!state?.active) return { ended: true };
      if (state.delay > 0) return { retryAfterSeconds: state.delay };
      const { rows: [attempt] } = await client.query(`
        INSERT INTO bughunt_submission (team_id, challenge_id, language, code, retry_key, total_tests, submitted_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, status`,
        [team.id, challenge.id, team.language, code, retryKey, challenge.tests.length, state.now_at]);
      return { attempt };
    });
  }

  async function standings() {
    const { rows } = await pool.query(`
      WITH scores AS (
        SELECT t.id AS "teamId", t.name AS "teamName", coalesce(sum(s.points), 0)::int AS points,
          count(s.submission_id)::int AS solved,
          coalesce(sum(floor(extract(epoch FROM (a.submitted_at - r.started_at)))), 0)::int AS repair
        FROM bughunt_team t CROSS JOIN bughunt_round r
        LEFT JOIN bughunt_solve s ON s.team_id = t.id
        LEFT JOIN bughunt_submission a ON a.id = s.submission_id
        WHERE r.id = 1 GROUP BY t.id
      )
      SELECT (rank() OVER (ORDER BY points DESC, repair))::int AS rank, "teamId", "teamName",
        points AS "round1Points", 0 AS "round2Points", points AS "totalPoints",
        solved AS "challengesSolved", repair AS "repairTimeSeconds"
      FROM scores ORDER BY rank, "teamId"`);
    return rows;
  }

  async function summary(team) {
    const { rows: [solves] } = await pool.query(`
      SELECT count(*)::int AS solved, coalesce(sum(points),0)::int AS points
      FROM bughunt_solve WHERE team_id = $1`, [team.id]);
    const { rows: [wrong] } = await pool.query(`
      SELECT count(*)::int AS "wrongSubmissions" FROM bughunt_submission
      WHERE team_id = $1 AND status IN ('wrong_answer','compile_error','runtime_error','time_limit')`, [team.id]);
    return { assigned: challenges.length, ...solves, ...wrong, tabSwitches: 0, penaltySeconds: 0 };
  }

  return {
    login, teamForToken, selectLanguage, challenges, solvedChallenges, currentRound, standings,
    ready: async () => { await pool.query('SELECT 1'); },
    active: async () => (await currentRound()).status === 'running',
    findChallenge: id => challenges.find(challenge => String(challenge.id) === id),
    summary,
    progress: async () => (await standings()).map(({ teamId, teamName, challengesSolved }) =>
      ({ teamId, teamName, cleared: challengesSolved, assigned: challenges.length })),
    async readDraft(team, id) {
      const { rows: [draft] } = await pool.query(
        'SELECT code FROM bughunt_draft WHERE team_id = $1 AND challenge_id = $2', [team.id, id]);
      return draft?.code;
    },
    saveDraft: (team, id, code) => pool.query(`
      INSERT INTO bughunt_draft VALUES ($1,$2,$3)
      ON CONFLICT (team_id, challenge_id) DO UPDATE SET code = excluded.code`, [team.id, id, code]),
    deleteDraft: (team, id) => pool.query(
      'DELETE FROM bughunt_draft WHERE team_id = $1 AND challenge_id = $2', [team.id, id]),
    findRetry, queueSubmission,
    async findSubmission(team, id) {
      if (!/^[1-9]\d{0,9}$/.test(id) || Number(id) > 2147483647) return;
      const { rows: [attempt] } = await pool.query(`
        SELECT ${verdictColumns} FROM bughunt_submission WHERE team_id = $1 AND id = $2`, [team.id, id]);
      return attempt;
    },
    async submissionHistory(team, id) {
      const { rows } = await pool.query(`
        SELECT ${verdictColumns} FROM bughunt_submission
        WHERE team_id = $1 AND challenge_id = $2 ORDER BY id DESC`, [team.id, id]);
      return rows;
    },
  };
}
