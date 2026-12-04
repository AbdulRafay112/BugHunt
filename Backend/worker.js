import { setTimeout as sleep } from 'node:timers/promises';
import { createJudge0 } from './judge0.js';
import { createJudgingQueue } from './models/judging-queue.js';
import { createPool } from './postgres.js';

const { DATABASE_URL, JUDGE0_URL, JUDGE0_AUTH_TOKEN } = process.env;
const concurrency = Number(process.env.JUDGE_WORKERS ?? 2);
if (!DATABASE_URL || !JUDGE0_URL || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
  throw new Error('Set DATABASE_URL, JUDGE0_URL, and JUDGE_WORKERS between 1 and 16.');
}
const judge = createJudge0({ url: JUDGE0_URL, authToken: JUDGE0_AUTH_TOKEN });
const pool = createPool(DATABASE_URL);
const queue = createJudgingQueue(pool);
let stopping = false;
const shutdown = new AbortController();
function stop() {
  stopping = true;
  shutdown.abort();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

async function reportHealth() {
  while (!stopping) {
    const reachable = await judge.reachable().catch(() => false);
    try {
      await pool.query(`INSERT INTO bughunt_worker_status VALUES (1, clock_timestamp(), $1)
        ON CONFLICT (id) DO UPDATE SET seen_at = EXCLUDED.seen_at, judge_reachable = EXCLUDED.judge_reachable`, [reachable]);
    } catch (error) {
      console.error('Worker status update failed', error.code ?? error.name);
    }
    await sleep(8000, undefined, { signal: shutdown.signal }).catch(error => {
      if (error.name !== 'AbortError') throw error;
    });
  }
}

async function work() {
  while (!stopping) {
    try {
      const job = await queue.claim();
      if (!job) {
        await sleep(350);
        continue;
      }
      let result;
      try {
        result = await judge.judge(job);
      } catch {
        console.warn('Judge0 attempt failed', { receipt: job.id, attempt: job.attempts });
        await queue.retry(job);
        continue;
      }
      await queue.finish(job, result);
    } catch (error) {
      console.error('Judging queue error', error.code ?? error.name);
      await sleep(1000);
    }
  }
}

await Promise.all([reportHealth(), ...Array.from({ length: concurrency }, work)]);
await pool.end();
