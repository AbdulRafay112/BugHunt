import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { languages } from '../fixtures.js';
import { transaction } from '../postgres.js';
import { hashCode, tokenHash, verifyCode } from './credentials.js';
import { createRoundControls, prepareRounds } from './rounds.js';
import { teamFinishedRepairs } from './competition-rules.js';
import { createTeamRecovery, prepareTeamRecovery } from './team-recovery.js';
import { createOrganizers, prepareOrganizers } from './organizers.js';
import { createAdminOperations } from './admin-operations.js';

const countedFailures = ['wrong_answer', 'compile_error', 'runtime_error', 'time_limit'];

const verdictColumns = `id, challenge_id AS "challengeId", status, passed_tests AS "passedTests",
  total_tests AS "totalTests", NULL AS message, points_awarded AS "pointsAwarded",
  submitted_at AS "submittedAt"`;

export async function createPostgresGame(pool) {
  await transaction(pool, async client => {
    await prepareRounds(client);
    await prepareTeamRecovery(client);
    await prepareOrganizers(client);
    await client.query('SELECT pg_advisory_xact_lock(19701253)');
    const { rows: [migration] } = await client.query(
      "SELECT to_regclass('bughunt_one_session_per_team') IS NOT NULL AS applied");
    if (!migration.applied) {
      await client.query(await readFile(new URL('../db/single-team-session.sql', import.meta.url), 'utf8'));
    }
    const { rows: [tabSwitch] } = await client.query(`
      SELECT EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'bughunt_team'::regclass
        AND attname = 'disqualified_round_id' AND NOT attisdropped) AS applied`);
    if (!tabSwitch.applied) {
      await client.query(await readFile(new URL('../db/tab-switch.sql', import.meta.url), 'utf8'));
    }
    const { rows: [strikes] } = await client.query(
      "SELECT to_regclass('bughunt_tab_switch') IS NOT NULL AS applied");
    if (!strikes.applied) {
      await client.query(await readFile(new URL('../db/tab-switch-strikes.sql', import.meta.url), 'utf8'));
    }
    const { rows: [restoration] } = await client.query(
      "SELECT to_regclass('bughunt_tab_switch_active_strikes') IS NOT NULL AS applied");
    if (!restoration.applied) {
      await client.query(await readFile(new URL('../db/team-restoration.sql', import.meta.url), 'utf8'));
    }
  });
  const catalogue = await pool.query(
    'SELECT id, position, content, round_id FROM bughunt_challenge ORDER BY round_id, position');
  const challenges = catalogue.rows.map(({ id, position, content, round_id }) =>
    ({ ...content, id, position, roundId: round_id }));
  const rounds = createRoundControls(pool, challenges);
  const dummyHash = await hashCode(randomBytes(32).toString('hex'));
  if (!challenges.length) throw new Error('Run the competition setup command before starting the API.');

  await rounds.currentRound();

  async function login(teamName, accessCode) {
    if (typeof teamName !== 'string' || typeof accessCode !== 'string' ||
        teamName.length > 100 || accessCode.length > 256) return;
    const { rows: [team] } = await pool.query(
      'SELECT id, name, language, code_hash FROM bughunt_team WHERE lower(name) = lower($1)', [teamName.trim()]);
    if (!await verifyCode(accessCode, team?.code_hash ?? dummyHash) || !team) return;
    const token = randomBytes(32).toString('base64url');
    return transaction(pool, async client => {
      const { rows: [currentTeam] } = await client.query(`
        SELECT id, name, language, disqualified_at FROM bughunt_team
        WHERE id = $1 AND code_hash = $2 FOR UPDATE`, [team.id, team.code_hash]);
      if (!currentTeam) return;
      if (currentTeam.disqualified_at) return { disqualified: true };
      const { rowCount: tabSwitches } = await client.query(
        'SELECT 1 FROM bughunt_tab_switch WHERE team_id = $1 AND cleared_at IS NULL', [team.id]);
      currentTeam.tabSwitches = tabSwitches;
      const { rowCount } = await client.query(`
        INSERT INTO bughunt_session (token_hash, team_id, expires_at)
        VALUES ($1, $2, now() + interval '12 hours')
        ON CONFLICT (team_id) DO UPDATE
        SET token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, session_id = EXCLUDED.session_id
        WHERE bughunt_session.expires_at <= now()`, [tokenHash(token), team.id]);
      return rowCount ? { token, team: currentTeam } : { activeSession: true };
    });
  }

  async function logout(token) {
    if (token?.length === 43) {
      await pool.query('DELETE FROM bughunt_session WHERE token_hash = $1', [tokenHash(token)]);
    }
  }

  async function teamForToken(token) {
    if (!token || token.length !== 43) return;
    const { rows: [team] } = await pool.query(`
      SELECT t.id, t.name, t.language,
        (SELECT count(*)::int FROM bughunt_tab_switch WHERE team_id = t.id AND cleared_at IS NULL) AS "tabSwitches"
      FROM bughunt_session s JOIN bughunt_team t ON t.id = s.team_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND t.disqualified_at IS NULL`, [tokenHash(token)]);
    return team;
  }

  async function reportTabSwitch(token, roundNo, eventId) {
    if (token?.length !== 43) return 'unauthorized';
    const hash = tokenHash(token);
    return transaction(pool, async client => {
      const { rows: [team] } = await client.query(`
        SELECT t.id, t.language FROM bughunt_session s JOIN bughunt_team t ON t.id = s.team_id
        WHERE s.token_hash = $1 AND s.expires_at > now() AND t.disqualified_at IS NULL
        FOR UPDATE OF t`, [hash]);
      const { rows: [previous] } = await client.query(`
        SELECT strike FROM bughunt_tab_switch WHERE token_hash = $1 AND event_id = $2`, [hash, eventId]);
      if (previous) return previous.strike === 1 ? 'warned' : 'disqualified';
      if (!team) return 'unauthorized';
      const { rowCount: activeSession } = await client.query(`
        SELECT 1 FROM bughunt_session WHERE token_hash = $1 AND expires_at > now() FOR UPDATE`, [hash]);
      if (!activeSession) return 'unauthorized';
      if (!team.language) return 'inactive';
      await client.query('SELECT id FROM bughunt_round ORDER BY id FOR SHARE');
      const state = await rounds.currentRound(client);
      if (state.roundNo !== roundNo || state.status !== 'running') return 'inactive';
      if (roundNo === 2 && teamFinishedRepairs(challenges, await solvedChallenges(team, client))) return 'inactive';
      const { rowCount } = await client.query(
        'SELECT 1 FROM bughunt_tab_switch WHERE team_id = $1 AND cleared_at IS NULL', [team.id]);
      const strike = rowCount + 1;
      await client.query(`
        INSERT INTO bughunt_tab_switch (team_id, strike, token_hash, event_id) VALUES ($1, $2, $3, $4)`,
      [team.id, strike, hash, eventId]);
      if (strike === 1) return 'warned';
      await client.query(`
        UPDATE bughunt_team SET disqualified_at = clock_timestamp(), disqualified_round_id = $2
        WHERE id = $1`, [team.id, roundNo]);
      await client.query('DELETE FROM bughunt_session WHERE token_hash = $1', [hash]);
      return 'disqualified';
    });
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

  async function solvedChallenges(team, client = pool) {
    const { rows } = await client.query('SELECT challenge_id FROM bughunt_solve WHERE team_id = $1', [team.id]);
    return new Set(rows.map(row => row.challenge_id));
  }

  async function findRetry(team, key) {
    const { rows: [attempt] } = await pool.query(
      'SELECT id, status FROM bughunt_submission WHERE team_id = $1 AND retry_key = $2', [team.id, key]);
    return attempt;
  }

  // The actual submission takes precedence over a delayed autosave.
  async function lockedAnswer(team, challengeId, client = pool) {
    const { rows: [answer] } = await client.query(`
      SELECT a.id, a.status, a.code FROM bughunt_submission a
      LEFT JOIN bughunt_solve s ON s.team_id = a.team_id AND s.challenge_id = a.challenge_id
      WHERE a.team_id = $1 AND a.challenge_id = $2
        AND (s.submission_id = a.id OR (s.submission_id IS NULL AND a.status IN ('queued', 'running')))
      ORDER BY a.id DESC LIMIT 1`, [team.id, challengeId]);
    return answer;
  }

  function queueSubmission(team, challenge, code, retryKey) {
    return transaction(pool, async client => {
      const { rows: [currentTeam] } = await client.query(
        'SELECT disqualified_at FROM bughunt_team WHERE id = $1 FOR UPDATE', [team.id]);
      if (currentTeam.disqualified_at) return { disqualified: true };
      const { rows: [previous] } = await client.query(
        'SELECT id, status FROM bughunt_submission WHERE team_id = $1 AND retry_key = $2', [team.id, retryKey]);
      if (previous) return { attempt: previous, duplicate: true };
      await client.query('SELECT id FROM bughunt_round WHERE id = $1 FOR SHARE', [challenge.roundId]);
      const { rows: [state] } = await client.query(`
        SELECT r.paused_at IS NULL AND now_at >= r.started_at AND now_at < r.ends_at AS active,
          last.ceil_delay AS delay, now_at
        FROM bughunt_round r CROSS JOIN (SELECT clock_timestamp() AS now_at) clock
        CROSS JOIN LATERAL (
          SELECT ceil(extract(epoch FROM (max(submitted_at) + interval '8 seconds' - now_at)))::int AS ceil_delay
          FROM bughunt_submission WHERE team_id = $1
        ) last WHERE r.id = $2`, [team.id, challenge.roundId]);
      if (!state?.active) return { ended: true };
      if (challenge.roundId === 2 && teamFinishedRepairs(challenges, await solvedChallenges(team, client))) {
        return { ended: true };
      }
      if (state.delay > 0) return { retryAfterSeconds: state.delay };
      if (await lockedAnswer(team, challenge.id, client)) return { locked: true };
      const { rows: [attempt] } = await client.query(`
        INSERT INTO bughunt_submission (team_id, challenge_id, language, code, retry_key, total_tests, submitted_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, status`,
        [team.id, challenge.id, team.language, code, retryKey, challenge.tests.length, state.now_at]);
      return { attempt };
    });
  }

  async function standings() {
    const { rows } = await pool.query(`
      WITH wrong AS (
        SELECT team_id, count(*)::int AS attempts FROM bughunt_submission
        WHERE status = ANY($1::text[]) GROUP BY team_id
      ), scores AS (
        SELECT t.id AS "teamId", t.name AS "teamName", coalesce(sum(s.points), 0)::int AS points,
          coalesce(sum(s.points) FILTER (WHERE c.round_id = 1), 0)::int AS "round1Points",
          coalesce(sum(s.points) FILTER (WHERE c.round_id = 2), 0)::int AS "round2Points",
          count(s.submission_id)::int AS solved, coalesce(wrong.attempts, 0) AS attempts,
          coalesce(sum(floor(extract(epoch FROM (a.submitted_at - r.started_at)))), 0)::int AS repair
        FROM bughunt_team t
        LEFT JOIN bughunt_solve s ON s.team_id = t.id
        LEFT JOIN bughunt_submission a ON a.id = s.submission_id
        LEFT JOIN bughunt_challenge c ON c.id = a.challenge_id
        LEFT JOIN bughunt_round r ON r.id = c.round_id
        LEFT JOIN wrong ON wrong.team_id = t.id
        WHERE t.disqualified_at IS NULL
        GROUP BY t.id, wrong.attempts
      )
      SELECT (rank() OVER (ORDER BY points DESC, attempts))::int AS rank, "teamId", "teamName",
        "round1Points", "round2Points", points AS "totalPoints",
        solved AS "challengesSolved", repair AS "repairTimeSeconds", attempts AS "wrongSubmissions"
      FROM scores ORDER BY rank, "teamId"`, [countedFailures]);
    return rows;
  }

  async function summary(team) {
    const { rows: [solves] } = await pool.query(`
      SELECT count(*)::int AS solved, coalesce(sum(points),0)::int AS points
      FROM bughunt_solve WHERE team_id = $1`, [team.id]);
    const { rows: [wrong] } = await pool.query(`
      SELECT count(*)::int AS "wrongSubmissions" FROM bughunt_submission
      WHERE team_id = $1 AND status = ANY($2::text[])`, [team.id, countedFailures]);
    return { assigned: challenges.length, ...solves, ...wrong, tabSwitches: team.tabSwitches ?? 0, penaltySeconds: 0 };
  }

  return {
    login, logout, teamForToken, reportTabSwitch, selectLanguage, challenges, solvedChallenges, ...rounds, standings,
    ...createTeamRecovery(pool),
    ...await createOrganizers(pool),
    ...createAdminOperations(pool, rounds),
    ready: async () => { await pool.query('SELECT 1'); },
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
    findRetry, queueSubmission, lockedAnswer,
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
