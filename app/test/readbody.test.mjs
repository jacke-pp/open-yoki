// A JSON body can arrive in several TCP chunks; a multi-byte character split across two chunks must survive intact.
// readBody glued the chunks as strings (one UTF-8 decode per chunk), corrupting the character into replacement marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

test('server: a JSON body split mid-character across chunks reaches the room intact', async () => {
  const { start } = await import('../server/index.mjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-body-'));
  const app = await start({ IDOL: 'example', DATA_DIR: dir, MODEL_OFF: '1', VOICE_OFF: '1', ON_AIR: 'off', NEWS_OFF: '1', MARKET_OFF: '1' });
  await new Promise(r => app.server.listen(0, '127.0.0.1', r));
  const port = app.server.address().port;
  const key = fs.readFileSync(path.join(dir, 'square-ingest.key'), 'utf8').trim();
  try {
    const body = Buffer.from(JSON.stringify({ items: [{ name: 'Ming', text: '你好世界' }] }));
    const cut = body.indexOf(Buffer.from('好')) + 1;   // after the first of the 3 UTF-8 bytes of '好'
    const head = Buffer.from(`POST /api/square/comments HTTP/1.0\r\nHost: 127.0.0.1\r\nX-Square-Key: ${key}\r\n` +
      `Content-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n`);
    // Connect first, then send the first chunk and only later the rest, so they arrive as two reads.
    const res = await new Promise((resolve, reject) => {
      const sock = net.connect(port, '127.0.0.1', () => {
        sock.write(Buffer.concat([head, body.subarray(0, cut)]));
        setTimeout(() => sock.end(body.subarray(cut)), 100);
      });
      let s = '';
      sock.setEncoding('utf8');
      sock.on('data', d => { s += d; });
      sock.on('error', reject);
      sock.on('end', () => {
        try { const [h, raw] = s.split('\r\n\r\n'); resolve({ status: Number(h.split(' ')[1]), body: JSON.parse(raw) }); }
        catch (err) { reject(err); }
      });
    });
    assert.deepEqual([res.status, res.body.took], [200, 1]);
    assert.equal(app.world.w.chat[0].text, '你好世界');
  } finally { await app.shutdown(); fs.rmSync(dir, { recursive: true, force: true }); }
});
