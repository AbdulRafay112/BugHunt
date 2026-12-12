import { createPool } from './postgres.js';

const pool = createPool(process.env.DATABASE_URL);
try {
  const { rows: [status] } = await pool.query(`
    SELECT judge_reachable
    FROM bughunt_worker_status
    WHERE id = 1 AND seen_at > clock_timestamp() - interval '90 seconds'
  `);
  process.exitCode = status?.judge_reachable ? 0 : 1;
} catch {
  process.exitCode = 1;
} finally {
  await pool.end();
}
