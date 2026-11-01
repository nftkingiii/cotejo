import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/server.js';

// The fetcher counts calls, so a refused request can be shown to fetch nothing.
let fetches = 0;
const fetcher = async () => { fetches++; return { ok: true, status: 200, final_url: 'https://example.org/', content_type: 'text/plain',
  truncated: false, sha256: '0'.repeat(64), bytes: 5, body: Buffer.from('hello'), fetched_at: new Date().toISOString() }; };

let server, base;
before(async () => {
  server = createServer({ fetcher, demo: false, token: 'test-token' });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const post = (path, headers = {}) => fetch(`${base}${path}`, { method: 'POST', headers,
  body: JSON.stringify(path === '/v1/match' ? { text: 'hello', quote: 'hello' } : { items: [{ url: 'https://example.org/' }] }) });

test('paid routes refuse a missing or wrong token before fetching anything', async () => {
  for (const headers of [{}, { authorization: 'Bearer wrong' }, { authorization: 'test-token' }, { authorization: 'Bearer test-token-and-more' }]) {
    const r = await post('/v1/check', headers);
    assert.equal(r.status, 401);
    assert.equal((await r.json()).error.code, 'unauthorized');
    assert.equal((await post('/v1/match', headers)).status, 401);
  }
  assert.equal(fetches, 0);
});

test('paid routes answer the right token', async () => {
  const headers = { authorization: 'Bearer test-token' };
  assert.equal((await post('/v1/check', headers)).status, 200);
  assert.equal((await post('/v1/match', headers)).status, 200);
  assert.equal(fetches, 1);
});

test('health stays open so the RelayMiner probe needs no token', async () => {
  const r = await fetch(`${base}/v1/health`);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { status: 'ok' });
});

test('with no token set the API stays open, as the demo needs', async () => {
  const open = createServer({ fetcher, demo: false, token: null });
  await new Promise((r) => open.listen(0, '127.0.0.1', r));
  const res = await fetch(`http://127.0.0.1:${open.address().port}/v1/match`, { method: 'POST', body: JSON.stringify({ text: 'a', quote: 'a' }) });
  assert.equal(res.status, 200);
  open.close();
});
