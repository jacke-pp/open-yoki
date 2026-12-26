// The ingest calls the README and SETUP describe: /api/ingest/comments and /api/ingest/room (the older /api/square/...
// names still work). They take the key in <data>/square-ingest.key in the x-square-key header.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

test('server: /api/ingest/comments and /api/ingest/room take chat lines and room events under the reader key', async () => {
  const { start } = await import('../server/index.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-ingest-'));
  const app = await start({ IDOL: 'example', DATA_DIR: dir, MODEL_OFF: '1', VOICE_OFF: '1', ON_AIR: 'off', NEWS_OFF: '1', MARKET_OFF: '1' });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const key = fs.readFileSync(path.join(dir, 'square-ingest.key'), 'utf8').trim();
  const post = async (p, body, k = key) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Square-Key': k }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json() }; };
  try {
    assert.equal((await post('/api/ingest/comments', { items: [{ name: 'Ming', text: 'are you an AI?' }] }, 'x'.repeat(key.length))).status, 403);
    const c = await post('/api/ingest/comments', { items: [{ name: 'Ming', text: 'are you an AI?' }] });
    assert.deepEqual([c.status, c.body.ok, c.body.took], [200, true, 1]);
    assert.equal(app.world.w.chat[0].text, 'are you an AI?');
    assert.deepEqual(app.brain.queue.filter(q => q.kind === 'chat').map(q => q.name), ['Ming']);
    const r = await post('/api/ingest/room', { online: 3, events: [{ type: 'enter', name: '小米粥' }] });
    assert.deepEqual([r.status, r.body.ok, r.body.online, r.body.took], [200, true, 3, 1]);
    assert.deepEqual(app.brain.queue.filter(q => q.kind === 'join').map(q => q.names), [['小米粥']]);
  } finally { await app.shutdown(); fs.rmSync(dir, { recursive: true, force: true }); }
});
