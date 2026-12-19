import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { createJudge0, JudgeInfrastructureError } from './judge0.js';

test('execution probe retries a transient status read without submitting another compile', async t => {
  let posts = 0;
  let reads = 0;
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      posts += 1;
      req.resume();
      res.end(JSON.stringify({ token: 'probe' }));
    } else if (++reads === 1) {
      res.writeHead(503).end();
    } else {
      res.end(JSON.stringify({ status: { id: reads === 2 ? 3 : 13 } }));
    }
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const judge = createJudge0({ url: `http://127.0.0.1:${server.address().port}`, compileOnce: false });
  assert.equal(await judge.probe('java'), true);
  assert.equal(posts, 1);
  await assert.rejects(judge.probe('java'), JudgeInfrastructureError);
  assert.equal(posts, 2);
});

test('a first-case syntax failure saves the remaining compiles and a compiler timeout stays an infrastructure error', async t => {
  let posts = 0;
  let diagnostics = 'syntax error';
  const server = createServer((req, res) => {
    if (req.method === 'POST') {
      posts += 1;
      req.resume();
      res.end(JSON.stringify({ token: 'compile' }));
    } else if (req.url.includes('fields=compile_output')) {
      res.end(JSON.stringify({ compile_output: Buffer.from(diagnostics).toString('base64') }));
    } else {
      res.end(JSON.stringify({ status: { id: 6 } }));
    }
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const judge = createJudge0({ url: `http://127.0.0.1:${server.address().port}`, compileOnce: false });
  const test = { input: '', expectedOutput: '42' };
  const job = { language: 'cpp', code: 'example', content: { tests: [test, test, test, test, test] } };
  assert.deepEqual(await judge.judge(job), { status: 'compile_error', passed: 0 });
  assert.equal(posts, 1);
  diagnostics = 'Compilation time limit exceeded.';
  await assert.rejects(judge.judge(job), JudgeInfrastructureError);
  assert.equal(posts, 2);
});

test('compile-once judges every case and posts again for an identical new submission', async t => {
  const batches = [];
  const results = [[4, 3, 3, 3, 3], [3, 3, 3, 3, 3], [3]];
  const server = createServer(async (req, res) => {
    if (req.method === 'POST') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      batches.push(JSON.parse(Buffer.concat(chunks)));
      return res.end(JSON.stringify({ token: String(batches.length) }));
    }
    const { pathname } = new URL(req.url, 'http://localhost');
    const codes = results[Number(pathname.split('/').at(-1)) - 1];
    res.end(JSON.stringify({ status: { id: codes[0] },
      message: Buffer.from('BUGHUNT_CASES_V1\n' + JSON.stringify(codes)).toString('base64') }));
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const judge = createJudge0({ url: `http://127.0.0.1:${server.address().port}`, compileOnce: true });
  const tests = Array.from({ length: 5 }, (_, i) => ({ input: `${i}\n`, expectedOutput: String(i) }));
  const job = { language: 'java', code: 'class Main {}', content: { tests } };

  assert.deepEqual(await judge.judge(job), { status: 'wrong_answer', passed: 4 });
  assert.deepEqual(await judge.judge(job), { status: 'accepted', passed: 5 });
  assert.equal(batches.length, 2);
  assert.equal(Object.hasOwn(batches[0], 'expected_output'), false);
  assert.deepEqual(batches[0], batches[1]);
  assert.equal(Buffer.from(batches[0].stdin, 'base64').toString(), 'BUGHUNT_CASES_V1\n' + JSON.stringify(tests));
  await assert.rejects(judge.judge(job), /complete set of test results/);
});
