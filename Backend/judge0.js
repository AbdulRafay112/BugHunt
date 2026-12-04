import { setTimeout as sleep } from 'node:timers/promises';

const languageIds = { cpp: 54, python: 71, java: 62 };
const encode = text => Buffer.from(text, 'utf8').toString('base64');
export const MAX_JUDGE_DURATION_MS = 120000;

export function createJudge0({ url, authToken, authHeader = 'X-Auth-Token' }) {
  const base = new URL(url);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new Error('JUDGE0_URL must be an HTTP(S) base URL.');
  }
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (authToken) headers.set(authHeader, authToken);
  async function request(path, { body, signal }) {
    const response = await fetch(base.href.replace(/\/$/, '') + path, {
      headers, signal, redirect: 'error',
      method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body),
    });
    if (!response.ok) throw new Error('Judge0 HTTP ' + response.status);
    return response.json();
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
    if (typeof token !== 'string' || !token) throw new Error('Judge0 did not return a token.');
    while (true) {
      const result = await request('/submissions/' + encodeURIComponent(token) + '?fields=status', { signal });
      const id = result.status?.id;
      if (id === 3) return 'accepted';
      if (id === 4) return 'wrong_answer';
      if (id === 5) return 'time_limit';
      if (id === 6) return 'compile_error';
      if (id >= 7 && id <= 12) return 'runtime_error';
      if (id !== 1 && id !== 2) throw new Error('Judge0 returned an unexpected verdict.');
      await sleep(350, undefined, { signal });
    }
  }

  return {
    reachable,
    async judge(job) {
      const signal = AbortSignal.timeout(job.language === 'java' ? MAX_JUDGE_DURATION_MS : 45000);
      let status = 'accepted';
      let passed = 0;
      for (const test of job.content.tests) {
        const verdict = await runTest(job, test, signal);
        if (verdict === 'compile_error') return { status: verdict, passed: 0 };
        if (verdict === 'accepted') passed += 1;
        else if (status === 'accepted') status = verdict;
      }
      return { status, passed };
    },
  };
}
