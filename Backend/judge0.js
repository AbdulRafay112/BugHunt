import { setTimeout as sleep } from 'node:timers/promises';

const languageIds = { cpp: 54, python: 71, java: 62 };
const encode = text => Buffer.from(text, 'utf8').toString('base64');
const compilerTimeout = 'Compilation time limit exceeded.';
const batchPrefix = 'BUGHUNT_CASES_V1\n';
export const MAX_JUDGE_DURATION_MS = 120000;
const TESTS_PER_BATCH = 2;
const probePrograms = {
  python: 'print(42)',
  cpp: '#include <iostream>\nstatic_assert(__cplusplus == 201703L, "C++17 required");\nint main() { std::cout << 42; }',
  java: 'class Main { public static void main(String[] args) { System.out.println(42); } }',
};

export class JudgeInfrastructureError extends Error {}

export function createJudge0({ url, authToken, authHeader = 'X-Auth-Token',
  javaBatchSize = 1, batchSize = TESTS_PER_BATCH, compileOnce = process.env.JUDGE0_COMPILE_ONCE === '1' }) {
  const base = new URL(url);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new Error('JUDGE0_URL must be an HTTP(S) base URL.');
  }
  if (![1, 2].includes(javaBatchSize)) throw new Error('Java batch size must be 1 or 2.');
  if (![1, 2, 3, 4].includes(batchSize)) throw new Error('Judge0 batch size must be between 1 and 4.');
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (authToken) headers.set(authHeader, authToken);
  async function request(path, { body, signal }) {
    for (let attempt = 0; ; attempt++) {
      let response;
      const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
      try {
        response = await fetch(base.href.replace(/\/$/, '') + path, {
          headers, signal: requestSignal, redirect: 'error',
          method: body ? 'POST' : 'GET',
          body: body && JSON.stringify(body),
        });
        if (response.ok) return await response.json();
      } catch (error) {
        if (body || attempt >= 2 || signal.aborted) throw error;
        response = undefined;
      }
      if (response && (body || attempt >= 2 || ![502, 503, 504].includes(response.status))) {
        await response.body?.cancel();
        throw new JudgeInfrastructureError('Judge0 HTTP ' + response.status);
      }
      // Retry reads of the same submission token. A repeated POST may compile again.
      await response?.body?.cancel();
      await sleep(250 * 2 ** attempt + Math.random() * 250, undefined, { signal });
    }
  }

  async function reachable() {
    const languages = await request('/languages', { signal: AbortSignal.timeout(2500) });
    return Array.isArray(languages) && Object.values(languageIds).every(
      id => languages.some(language => language.id === id));
  }

  async function runSubmission(job, input, expectedOutput, signal, multiCase) {
    const { token } = await request('/submissions?base64_encoded=true&wait=false', {
      signal,
      body: {
        language_id: languageIds[job.language],
        source_code: encode(job.code),
        stdin: encode(input),
        ...(expectedOutput !== undefined && { expected_output: encode(expectedOutput) }),
        ...(job.language === 'cpp' && { compiler_options: '-std=c++17' }),
        enable_network: false,
        cpu_time_limit: job.language === 'java' ? 5 : 2,
        wall_time_limit: job.language === 'java' ? 12 : 5,
        memory_limit: 256000,
      },
    });
    if (typeof token !== 'string' || !token) throw new JudgeInfrastructureError('Judge0 did not return a token.');
    const path = '/submissions/' + encodeURIComponent(token);
    const fields = multiCase ? '?base64_encoded=true&fields=status,message' : '?fields=status';
    while (true) {
      const result = await request(path + fields, { signal });
      const id = result.status?.id;
      if (id === 6) {
        const { compile_output: output } = await request(
          path + '?base64_encoded=true&fields=compile_output', { signal });
        if (typeof output === 'string' && Buffer.from(output, 'base64').toString('utf8').trim() === compilerTimeout) {
          throw new JudgeInfrastructureError('Judge0 compiler timed out.');
        }
        return result;
      }
      if (caseVerdict(id)) return result;
      if (id !== 1 && id !== 2) throw new JudgeInfrastructureError(`Judge0 returned status ${id ?? 'unknown'}.`);
      await sleep(350 + Math.random() * 150, undefined, { signal });
    }
  }

  async function runTest(job, test, signal) {
    const result = await runSubmission(job, test.input, test.expectedOutput, signal, false);
    return result.status.id === 6 ? 'compile_error' : caseVerdict(result.status.id);
  }

  async function runAllTests(job, tests, signal) {
    const result = await runSubmission(job, batchPrefix + JSON.stringify(tests), undefined, signal, true);
    if (result.status.id === 6) return { status: 'compile_error', passed: 0 };

    const message = typeof result.message === 'string' ? Buffer.from(result.message, 'base64').toString('utf8') : '';
    let codes;
    try {
      if (message.startsWith(batchPrefix)) codes = JSON.parse(message.slice(batchPrefix.length));
    } catch {
      throw new JudgeInfrastructureError('Judge0 returned malformed test results.');
    }
    if (!Array.isArray(codes) || codes.length !== tests.length || !codes.every(caseVerdict) ||
        (codes.find(code => code !== 3) ?? 3) !== result.status.id) {
      throw new JudgeInfrastructureError('Judge0 did not return a complete set of test results.');
    }
    return { status: caseVerdict(result.status.id), passed: codes.filter(code => code === 3).length };
  }

  return {
    reachable,
    async probe(language = 'python') {
      const job = { language, code: probePrograms[language] };
      const test = { input: '', expectedOutput: '42' };
      const signal = AbortSignal.timeout(35000);
      if (compileOnce) return (await runAllTests(job, [test], signal)).status === 'accepted';
      return (await runTest(job, test, signal)) === 'accepted';
    },
    async judge(job, leaseSignal) {
      const controller = new AbortController();
      const timeout = AbortSignal.timeout(MAX_JUDGE_DURATION_MS);
      const signal = AbortSignal.any(leaseSignal ? [controller.signal, timeout, leaseSignal] : [controller.signal, timeout]);
      let status = 'accepted';
      let passed = 0;
      try {
        const { tests } = job.content;
        if (compileOnce) return await runAllTests(job, tests, signal);
        // Unmodified Judge0 hosts use a separate submission per case.
        const parallelism = job.language === 'java' ? javaBatchSize : batchSize;
        // A failed compile applies to every case, so use the first case to catch it once.
        let offset = 0;
        while (offset < tests.length) {
          const size = offset === 0 && job.language !== 'python' && tests.length % parallelism === 1 ? 1 : parallelism;
          const batch = tests.slice(offset, offset + size);
          const verdicts = await Promise.all(batch.map(test => runTest(job, test, signal)));
          for (const verdict of verdicts) {
            if (verdict === 'compile_error') return { status: verdict, passed: 0 };
            if (verdict === 'accepted') passed += 1;
            else if (status === 'accepted') status = verdict;
          }
          offset += size;
        }
        return { status, passed };
      } catch (error) {
        if (timeout.aborted && !leaseSignal?.aborted) {
          throw new JudgeInfrastructureError('Judge0 did not finish within the worker deadline.', { cause: error });
        }
        throw error;
      } finally {
        controller.abort();
      }
    },
  };
}

function caseVerdict(id) {
  if (id === 3) return 'accepted';
  if (id === 4) return 'wrong_answer';
  if (id === 5) return 'time_limit';
  if (Number.isInteger(id) && id >= 7 && id <= 12) return 'runtime_error';
  return null;
}
