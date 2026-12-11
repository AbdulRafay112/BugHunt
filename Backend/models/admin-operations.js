import { transaction } from '../postgres.js';

export function createAdminOperations(pool, rounds) {
  return {
    async disqualifyTeam(teamId, reason, organizer) {
      return transaction(pool, async client => {
        const { rows: [team] } = await client.query(
          'SELECT disqualified_at FROM bughunt_team WHERE id = $1 FOR UPDATE', [teamId]);
        if (!team) return 'missing';
        if (team.disqualified_at) return 'conflict';
        await client.query('SELECT id FROM bughunt_round ORDER BY id FOR SHARE');
        const state = await rounds.currentRound(client);
        await client.query(`UPDATE bughunt_team SET disqualified_at = clock_timestamp(),
          disqualified_round_id = $2 WHERE id = $1`, [teamId, state.roundNo]);
        await client.query('DELETE FROM bughunt_session WHERE team_id = $1', [teamId]);
        await client.query(`INSERT INTO bughunt_admin_event (organizer, action, team_id, message)
          VALUES ($1, 'disqualification', $2, $3)`, [organizer, teamId, reason]);
        return 'disqualified';
      });
    },
    async restoreTeam(teamId, reason, organizer) {
      return transaction(pool, async client => {
        const { rows: [team] } = await client.query(
          'SELECT disqualified_at FROM bughunt_team WHERE id = $1 FOR UPDATE', [teamId]);
        if (!team) return 'missing';
        if (!team.disqualified_at) return 'conflict';
        const { rowCount } = await client.query(`SELECT 1 FROM bughunt_tab_switch
          WHERE team_id = $1 AND strike = 2 AND cleared_at IS NULL`, [teamId]);
        if (!rowCount) return 'conflict';
        await client.query(`UPDATE bughunt_tab_switch SET cleared_at = clock_timestamp()
          WHERE team_id = $1 AND cleared_at IS NULL`, [teamId]);
        await client.query(`UPDATE bughunt_team SET disqualified_at = NULL, disqualified_round_id = NULL
          WHERE id = $1`, [teamId]);
        await client.query(`INSERT INTO bughunt_admin_event (organizer, action, team_id, message)
          VALUES ($1, 'team_restore', $2, $3)`, [organizer, teamId, reason]);
        return 'restored';
      });
    },
    async releaseTeamSession(teamId, sessionId, reason, organizer) {
      return transaction(pool, async client => {
        const { rowCount } = await client.query('SELECT id FROM bughunt_team WHERE id = $1 FOR UPDATE', [teamId]);
        if (!rowCount) return 'missing';
        const result = await client.query(`
          DELETE FROM bughunt_session WHERE team_id = $1 AND expires_at > now()
          AND session_id = $2`, [teamId, sessionId]);
        if (!result.rowCount) return 'conflict';
        await client.query(`
          INSERT INTO bughunt_admin_event (organizer, action, team_id, message)
          VALUES ($1, 'session_release', $2, $3)`, [organizer, teamId, reason]);
        return 'released';
      });
    },
    async addAnnouncement(message, organizer) {
      const { rows: [announcement] } = await pool.query(`
        INSERT INTO bughunt_admin_event (organizer, action, message) VALUES ($1, 'announcement', $2)
        RETURNING id, message, created_at AS "createdAt"`, [organizer, message]);
      return announcement;
    },
    async latestAnnouncement() {
      const { rows: [announcement] } = await pool.query(`
        SELECT id, message, created_at AS "createdAt" FROM bughunt_admin_event
        WHERE action = 'announcement' ORDER BY id DESC LIMIT 1`);
      return announcement ?? null;
    },
    async adminActivity() {
      const { rows } = await pool.query(`
        SELECT * FROM (
          SELECT 'round:' || id AS id, action, organizer, round_id AS "roundNo", NULL::int AS "teamId",
            NULL::text AS message, performed_at AS "createdAt", ends_at AS "endsAt"
          FROM bughunt_round_action
          UNION ALL
          SELECT 'code:' || team_id || ':' || code_version, 'replace_code', organizer, NULL, team_id, reason, changed_at, NULL
          FROM bughunt_team_code_change
          UNION ALL
          SELECT 'event:' || id, action, organizer, NULL, team_id, message, created_at, NULL
          FROM bughunt_admin_event
        ) activity ORDER BY "createdAt" DESC, id DESC LIMIT 50`);
      return rows;
    },
    async adminOverview() {
      const { rows: [overview] } = await pool.query(`
        SELECT (SELECT count(*)::int FROM bughunt_team) AS teams,
          (SELECT count(*)::int FROM bughunt_session WHERE expires_at > now()) AS "activeTeams",
          (SELECT seen_at FROM bughunt_worker_status WHERE id = 1) AS "workerLastSeenAt",
          (SELECT judge_reachable FROM bughunt_worker_status WHERE id = 1) AS "judgeReachable",
          COALESCE((SELECT jsonb_object_agg(round_id, count) FROM
            (SELECT round_id, count(*)::int FROM bughunt_challenge GROUP BY round_id) rounds), '{}'::jsonb) AS questions,
          count(*) FILTER (WHERE status = 'queued')::int AS queued,
          count(*) FILTER (WHERE status = 'running')::int AS running,
          min(submitted_at) FILTER (WHERE status = 'queued') AS "oldestQueuedAt",
          count(*) FILTER (WHERE status = 'internal_error' AND submitted_at >= now() - interval '15 minutes')::int AS "recentErrors"
        FROM bughunt_submission`);
      return overview;
    },
    async recentJudgeErrors() {
      const { rows } = await pool.query(`
        SELECT s.id AS "submissionId", s.team_id AS "teamId", t.name AS "teamName",
          s.challenge_id AS "challengeId", s.language, s.submitted_at AS "submittedAt"
        FROM bughunt_submission s JOIN bughunt_team t ON t.id = s.team_id
        WHERE s.status = 'internal_error' ORDER BY s.submitted_at DESC, s.id DESC LIMIT 30`);
      return rows;
    },
    async retryJudgeErrors(organizer) {
      return transaction(pool, async client => {
        const { rowCount } = await client.query(`SELECT 1 FROM bughunt_worker_status
          WHERE id = 1 AND judge_reachable AND seen_at > now() - interval '30 seconds'`);
        if (!rowCount) return null;
        const { rowCount: requeued } = await client.query(`UPDATE bughunt_submission
          SET status = 'queued', attempts = 0, available_at = now(), lease_token = NULL, lease_until = NULL
          WHERE status = 'internal_error'`);
        if (requeued) await client.query(`INSERT INTO bughunt_admin_event (organizer, action, message)
          VALUES ($1, 'judge_retry', $2)`, [organizer, `Requeued ${requeued} failed judging receipts.`]);
        return { requeued };
      });
    },
  };
}
