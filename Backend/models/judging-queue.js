import { randomUUID } from 'node:crypto';
import { transaction } from '../postgres.js';
import { MAX_JUDGE_DURATION_MS } from '../judge0.js';

export function createJudgingQueue(pool, { javaWorkers = null,
  leaseSeconds = Math.ceil(MAX_JUDGE_DURATION_MS / 1000) + 30 } = {}) {
  return {
    async claim(languages = null) {
      return transaction(pool, async client => {
        if (javaWorkers !== null) await client.query('SELECT pg_advisory_xact_lock(19701254)');
        const lease = randomUUID();
        await client.query(`
          UPDATE bughunt_submission SET status = 'internal_error', lease_token = NULL, lease_until = NULL
          WHERE status = 'running' AND lease_until <= now() AND attempts >= 3`);
        const { rows: [job] } = await client.query(`
          WITH next AS (
            SELECT id FROM bughunt_submission
            WHERE attempts < 3 AND ((status = 'queued' AND available_at <= now())
              OR (status = 'running' AND lease_until <= now()))
            AND ($4::text[] IS NULL OR language = ANY($4))
            AND ($3::integer IS NULL OR language <> 'java' OR (
              SELECT count(*) FROM bughunt_submission
              WHERE language = 'java' AND status = 'running' AND lease_until > now()
            ) < $3)
            ORDER BY EXISTS (SELECT 1 FROM bughunt_submission active
              WHERE active.team_id = bughunt_submission.team_id AND active.status = 'running'
                AND active.lease_until > now()), available_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
          )
          UPDATE bughunt_submission s SET status = 'running', attempts = s.attempts + 1,
            lease_token = $1, lease_until = now() + $2 * interval '1 second'
          FROM next, bughunt_challenge c
          WHERE s.id = next.id AND c.id = s.challenge_id
          RETURNING s.id, s.team_id, s.challenge_id, s.language, s.code, s.attempts, c.content`,
        [lease, leaseSeconds, javaWorkers, languages]);
        return job && { ...job, lease };
      });
    },

    async renew(job) {
      const { rowCount } = await pool.query(`UPDATE bughunt_submission
        SET lease_until = now() + $3 * interval '1 second'
        WHERE id = $1 AND lease_token = $2 AND status = 'running' AND lease_until > now()`,
      [job.id, job.lease, leaseSeconds]);
      return rowCount === 1;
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
