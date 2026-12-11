import { setTimeout as sleep } from 'node:timers/promises';
import { createJudge0, JudgeInfrastructureError } from './judge0.js';
import { createJudgingQueue } from './models/judging-queue.js';
import { createPool } from './postgres.js';

const { DATABASE_URL, JUDGE0_URL, JUDGE0_AUTH_TOKEN } = process.env;
const concurrency = Number(process.env.JUDGE_WORKERS ?? 2);
const javaWorkers = Number(process.env.JUDGE_JAVA_WORKERS ?? 1);
if (!DATABASE_URL || !JUDGE0_URL || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) {
  throw new Error('Set DATABASE_URL, JUDGE0_URL, and JUDGE_WORKERS between 1 and 16.');
}
if (!Number.isInteger(javaWorkers) || javaWorkers < 1 || javaWorkers > concurrency) {
  throw new Error('Set JUDGE_JAVA_WORKERS between 1 and JUDGE_WORKERS.');
}
const judge = createJudge0({ url: JUDGE0_URL, authToken: JUDGE0_AUTH_TOKEN,
  javaBatchSize: Number(process.env.JUDGE_JAVA_CASES_IN_PARALLEL ?? 1) });
const pool = createPool(DATABASE_URL);
const queue = createJudgingQueue(pool, { javaWorkers });
let stopping = false;
let judgeReachable = false;
const pendingProbes = new Set(['python', 'cpp', 'java']);
let failureGeneration = 0;
const shutdown = new AbortController();
function stop() {
  stopping = true;
  shutdown.abort();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

async function reportHealth() {
  while (!stopping) {
    const generation = failureGeneration;
    const apiReachable = await judge.reachable().catch(() => false);
    if (!apiReachable) pendingProbes.add('python');
    if (apiReachable) {
      for (const language of [...pendingProbes]) {
        if (stopping || generation !== failureGeneration) break;
        if (!await judge.probe(language).catch(() => false)) break;
        if (generation === failureGeneration) pendingProbes.delete(language);
      }
    }
    judgeReachable = apiReachable && pendingProbes.size === 0 && generation === failureGeneration;
    try {
      await pool.query(`INSERT INTO bughunt_worker_status VALUES (1, clock_timestamp(), $1)
        ON CONFLICT (id) DO UPDATE SET seen_at = EXCLUDED.seen_at, judge_reachable = EXCLUDED.judge_reachable`, [judgeReachable]);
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
      if (!judgeReachable) {
        await sleep(1000);
        continue;
      }
      const job = await queue.claim();
      if (!job) {
        await sleep(350);
        continue;
      }
      let result;
      try {
        result = await judge.judge(job);
      } catch (error) {
        console.warn('Judge0 attempt failed', { receipt: job.id, attempt: job.attempts });
        if (error instanceof JudgeInfrastructureError || ['TimeoutError', 'TypeError'].includes(error.name)) {
          failureGeneration += 1;
          pendingProbes.add(job.language);
          judgeReachable = false;
          await pool.query('UPDATE bughunt_worker_status SET judge_reachable = false WHERE id = 1')
            .catch(error => console.error('Could not publish Judge0 failure', error.code ?? error.name));
        }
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
