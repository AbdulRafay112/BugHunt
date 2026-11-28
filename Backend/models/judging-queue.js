import { randomUUID } from 'node:crypto';
import { transaction } from '../postgres.js';

export function createJudgingQueue(pool) {
  return {
    async claim() {
      const lease = randomUUID();
      await pool.query(`
        UPDATE bughunt_submission SET status = 'internal_error', lease_token = NULL, lease_until = NULL
        WHERE status = 'running' AND lease_until <= now() AND attempts >= 3`);
      const { rows: [job] } = await pool.query(`
        WITH next AS (
          SELECT id FROM bughunt_submission
          WHERE attempts < 3 AND ((status = 'queued' AND available_at <= now())
            OR (status = 'running' AND lease_until <= now()))
          ORDER BY available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
        )
        UPDATE bughunt_submission s SET status = 'running', attempts = s.attempts + 1,
          lease_token = $1, lease_until = now() + interval '90 seconds'
        FROM next, bughunt_challenge c
        WHERE s.id = next.id AND c.id = s.challenge_id
        RETURNING s.id, s.team_id, s.challenge_id, s.language, s.code, s.attempts, c.content`, [lease]);
      return job && { ...job, lease };
    },

    async retry(job) {
      await pool.query(`
        UPDATE bughunt_submission
        SET status = CASE WHEN attempts >= 3 THEN 'internal_error' ELSE 'queued' END,
          available_at = now() + attempts * interval '2 seconds', lease_until = NULL, lease_token = NULL
        WHERE id = $1 AND lease_token = $2 AND status = 'running'`, [job.id, job.lease]);
    },

    async finish(job, { status, passed }) {
      return transaction(pool, async client => {
        const { rowCount } = await client.query(`
          UPDATE bughunt_submission SET status = $3, passed_tests = $4, lease_token = NULL, lease_until = NULL
          WHERE id = $1 AND lease_token = $2 AND status = 'running'`, [job.id, job.lease, status, passed]);
        if (!rowCount || status !== 'accepted') return;
        const solve = await client.query(`
          INSERT INTO bughunt_solve VALUES ($1,$2,$3,$4)
          ON CONFLICT (team_id, challenge_id) DO NOTHING`,
          [job.team_id, job.challenge_id, job.id, job.content.points]);
        if (solve.rowCount) {
          await client.query('UPDATE bughunt_submission SET points_awarded = $2 WHERE id = $1',
            [job.id, job.content.points]);
        }
      });
    },
  };
}
