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
  javaBatchSize: Number(process.env.JUDGE_JAVA_CASES_IN_PARALLEL ?? 1),
  batchSize: Number(process.env.JUDGE_CASES_IN_PARALLEL ?? 2) });
const pool = createPool(DATABASE_URL);
const queue = createJudgingQueue(pool, { javaWorkers, leaseSeconds: 30 });
let stopping = false;
let apiReachable = false;
const languages = ['python', 'cpp', 'java'];
const pendingProbes = new Set(languages);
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
    apiReachable = await judge.reachable().catch(() => false);
    if (!apiReachable) for (const language of languages) pendingProbes.add(language);
    if (apiReachable) {
      for (const language of [...pendingProbes]) {
        if (stopping || generation !== failureGeneration) break;
        if (await judge.probe(language).catch(() => false) && generation === failureGeneration) {
          pendingProbes.delete(language);
        }
      }
    }
    const judgeReachable = apiReachable && pendingProbes.size === 0;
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

async function renewLease(job, controller) {
  const { signal } = controller;
  while (!signal.aborted) {
    await sleep(8000, undefined, { signal }).catch(error => {
      if (!signal.aborted) throw error;
    });
    if (signal.aborted) return;
    try {
      if (!(await queue.renew(job))) controller.abort();
    } catch (error) {
      console.error('Judging lease renewal failed', { receipt: job.id, error: error.code ?? error.name });
    }
  }
}

async function work() {
  while (!stopping) {
    try {
      const ready = apiReachable ? languages.filter(language => !pendingProbes.has(language)) : [];
      if (!ready.length) {
        await sleep(1000);
        continue;
      }
      const job = await queue.claim(ready);
      if (!job) {
        await sleep(350);
        continue;
      }
      let result;
      const lease = new AbortController();
      const renewal = renewLease(job, lease);
      try {
        result = await judge.judge(job, lease.signal);
      } catch (error) {
        if (lease.signal.aborted) continue;
        console.warn('Judge0 attempt failed', { receipt: job.id, attempt: job.attempts });
        if (error instanceof JudgeInfrastructureError || ['TimeoutError', 'TypeError'].includes(error.name)) {
          failureGeneration += 1;
          pendingProbes.add(job.language);
          await pool.query('UPDATE bughunt_worker_status SET judge_reachable = false WHERE id = 1')
            .catch(error => console.error('Could not publish Judge0 failure', error.code ?? error.name));
        }
        await queue.retry(job);
        continue;
      } finally {
        lease.abort();
        await renewal;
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
