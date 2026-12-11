import { setTimeout as sleep } from 'node:timers/promises';

const languageIds = { cpp: 54, python: 71, java: 62 };
const encode = text => Buffer.from(text, 'utf8').toString('base64');
const compilerTimeout = 'Compilation time limit exceeded.';
export const MAX_JUDGE_DURATION_MS = 120000;
const TESTS_PER_BATCH = 2;
const probePrograms = {
  python: 'print(42)',
  cpp: '#include <iostream>\nstatic_assert(__cplusplus == 201703L, "C++17 required");\nint main() { std::cout << 42; }',
  java: 'class Main { public static void main(String[] args) { System.out.println(42); } }',
};

export class JudgeInfrastructureError extends Error {}

export function createJudge0({ url, authToken, authHeader = 'X-Auth-Token', javaBatchSize = 1 }) {
  const base = new URL(url);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new Error('JUDGE0_URL must be an HTTP(S) base URL.');
  }
  if (![1, 2].includes(javaBatchSize)) throw new Error('Java batch size must be 1 or 2.');
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (authToken) headers.set(authHeader, authToken);
  async function request(path, { body, signal }) {
    for (let attempt = 0; ; attempt++) {
      let response;
      try {
        response = await fetch(base.href.replace(/\/$/, '') + path, {
          headers, signal, redirect: 'error',
          method: body ? 'POST' : 'GET',
          body: body && JSON.stringify(body),
        });
      } catch (error) {
        if (body || attempt >= 2 || signal.aborted) throw error;
      }
      if (response?.ok) return response.json();
      if (response && (body || attempt >= 2 || ![502, 503, 504].includes(response.status))) {
        throw new JudgeInfrastructureError('Judge0 HTTP ' + response.status);
      }
      // Retry reads of the same submission token. A repeated POST may compile again.
      await response?.body?.cancel();
      await sleep(350 * (attempt + 1), undefined, { signal });
    }
  }

  async function reachable() {
    const languages = await request('/languages', { signal: AbortSignal.timeout(2500) });
    return Array.isArray(languages) && Object.values(languageIds).every(
      id => languages.some(language => language.id === id));
  }

  async function runTest(job, test, signal) {
    const { token } = await request('/submissions?base64_encoded=true&wait=false', {
      signal,
      body: {
        language_id: languageIds[job.language],
        source_code: encode(job.code),
        stdin: encode(test.input),
        expected_output: encode(test.expectedOutput),
        ...(job.language === 'cpp' && { compiler_options: '-std=c++17' }),
        enable_network: false,
        cpu_time_limit: job.language === 'java' ? 5 : 2,
        wall_time_limit: job.language === 'java' ? 12 : 5,
        memory_limit: 256000,
      },
    });
    if (typeof token !== 'string' || !token) throw new JudgeInfrastructureError('Judge0 did not return a token.');
    while (true) {
      const result = await request('/submissions/' + encodeURIComponent(token) + '?fields=status', { signal });
      const id = result.status?.id;
      if (id === 3) return 'accepted';
      if (id === 4) return 'wrong_answer';
      if (id === 5) return 'time_limit';
      if (id === 6) {
        const { compile_output: output } = await request(
          '/submissions/' + encodeURIComponent(token) + '?base64_encoded=true&fields=compile_output', { signal });
        if (typeof output === 'string' && Buffer.from(output, 'base64').toString('utf8').trim() === compilerTimeout) {
          throw new JudgeInfrastructureError('Judge0 compiler timed out.');
        }
        return 'compile_error';
      }
      if (id >= 7 && id <= 12) return 'runtime_error';
      if (id !== 1 && id !== 2) throw new JudgeInfrastructureError(`Judge0 returned status ${id ?? 'unknown'}.`);
      await sleep(350, undefined, { signal });
    }
  }

  return {
    reachable,
    async probe(language = 'python') {
      return (await runTest({ language, code: probePrograms[language] },
        { input: '', expectedOutput: '42' }, AbortSignal.timeout(20000))) === 'accepted';
    },
    async judge(job) {
      const controller = new AbortController();
      const timeout = AbortSignal.timeout(job.language === 'java' ? MAX_JUDGE_DURATION_MS : 45000);
      const signal = AbortSignal.any([controller.signal, timeout]);
      let status = 'accepted';
      let passed = 0;
      try {
        const { tests } = job.content;
        // Each case remains a separate sandboxed submission. Keep parallelism bounded.
        const batchSize = job.language === 'java' ? javaBatchSize : TESTS_PER_BATCH;
        for (let offset = 0; offset < tests.length; offset += batchSize) {
          const batch = tests.slice(offset, offset + batchSize);
          const verdicts = await Promise.all(batch.map(test => runTest(job, test, signal)));
          for (const verdict of verdicts) {
            if (verdict === 'compile_error') return { status: verdict, passed: 0 };
            if (verdict === 'accepted') passed += 1;
            else if (status === 'accepted') status = verdict;
          }
        }
        return { status, passed };
      } finally {
        controller.abort();
      }
    },
  };
}
