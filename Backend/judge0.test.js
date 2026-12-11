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
  const judge = createJudge0({ url: `http://127.0.0.1:${server.address().port}` });
  assert.equal(await judge.probe('java'), true);
  assert.equal(posts, 1);
  await assert.rejects(judge.probe('java'), JudgeInfrastructureError);
  assert.equal(posts, 2);
});
