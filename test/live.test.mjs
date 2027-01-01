import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { Auth } from '../auth.mjs';
import { Obs } from '../obs.mjs';
import { Lock } from '../lock.mjs';
import { Power } from '../power.mjs';
import { createApp } from '../server.mjs';
const nap = ms => new Promise(r => setTimeout(r, ms));
async function up() {
  const d = mkdtempSync(path.join(os.tmpdir(), 'obsl-')), auth = new Auth(path.join(d, 'p')), lock = new Lock(path.join(d, 'l')), did = [], asked = [], frames = [];
  const obs = Object.assign(new EventEmitter(), { n: 0, still: false, state: () => ({ obs: 'open' }), watch() {}, rate: () => ({ gap: 20, size: 0 }), frame: async (w, q) => { asked.push(w); return Buffer.from('pic' + (obs.still ? 0 : obs.n++)); } });
  const laptop = Object.assign(new EventEmitter(), { fail: '', call: async (w, a) => { if (w === 'screens') return [{ width: 1920 }, { width: 2560 }]; did.push([w, a]); if (laptop.fail) throw new Error(laptop.fail); } });
  const srv = createApp({ obs, auth, lock, laptop, port: 1, screens: { frame: async (...f) => { frames.push(f); return Buffer.from('desk' + frames.length); } }, power: new Power({ obs }), share: {}, later: Object.assign(new EventEmitter(), { state: () => null }), favourites: path.join(d, 'f') });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port, { token } = auth.pair(auth.currentPin(), 'P'), me = auth.phones[0].id;
  const open = (over = {}) => new Promise(ok => { // a bare client, so odd messages can be sent too
    const h = { Host: `localhost:${port}`, Origin: `http://localhost:${port}`, Cookie: 'obsremote=' + token, Upgrade: 'websocket', Connection: 'Upgrade', 'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==', 'Sec-WebSocket-Version': '13', ...over };
    const s = net.connect(port, '127.0.0.1'), c = { s, got: [], shut: false }; let b = Buffer.alloc(0), on = false;
    c.raw = (op, d, mask = true) => { d = Buffer.from(d); const k = Buffer.from([1, 2, 3, 4]), len = d.length < 126 ? Buffer.from([(mask ? 128 : 0) | d.length]) : Buffer.from([(mask ? 128 : 0) | 126, d.length >> 8, d.length & 255]); return Buffer.concat([Buffer.from([128 | op]), len, ...(mask ? [k, d.map((x, i) => x ^ k[i & 3])] : [d])]); };
    c.say = o => s.write(c.raw(1, JSON.stringify(o))); s.on('close', () => { c.shut = true; ok(c); }); s.on('error', () => {});
    s.on('data', d => { b = Buffer.concat([b, d]); if (!on) { const i = b.indexOf('\r\n\r\n'); if (i < 0) return; c.status = +b.toString('latin1', 9, 12); c.head = b.toString('latin1', 0, i); b = b.subarray(i + 4); on = true; ok(c); }
      while (c.status === 101 && b.length >= 2 && b.length >= 2 + b[1]) { c.got.push([b[0] & 15, b.toString('utf8', 2, 2 + b[1])]); b = b.subarray(2 + b[1]); } });
    s.write(`GET ${over.path ?? '/api/live'} HTTP/1.1\r\n${Object.entries(h).filter(([k, v]) => v && k !== 'path').map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`); });
  return { obs, laptop, lock, auth, me, did, asked, frames, open, close: () => { srv.closeAllConnections(); srv.close(); } };
}
test('only a paired device on our own page gets the open line', async () => { const a = await up();
  assert.equal((await a.open({ Cookie: '' })).status, 401); assert.equal((await a.open({ Origin: 'http://evil.example' })).status, 403); assert.equal((await a.open({ Origin: '' })).status, 403);
  assert.equal((await a.open({ Host: 'evil.example', Origin: 'http://evil.example' })).status, 403); assert.equal((await a.open({ path: '/api/other' })).status, 404);
  const c = await a.open(); assert.equal(c.status, 101); assert.match(c.head, /s3pPLMBiTxaQ9kYGzzhZRbK\+xOo=/); a.close(); });
test('input needs the PIN, keeps its order, and nothing else gets through', async () => { const a = await up(), c = await a.open();
  c.say({ u: '/api/mouse', b: { x: 5 } }); await nap(40); assert.deepEqual(a.did, []); assert.deepEqual(c.got, [[1, '{"locked":true}']]);
  a.lock.choose(a.me, '4821'); c.s.write(Buffer.concat([...Array(60)].map((_, i) => c.raw(1, JSON.stringify({ u: '/api/mouse', b: { x: i + 1 } }))))); c.say({ u: '/api/mouse', b: { button: 'left' } }); c.say({ u: '/api/type', b: { text: 'নমস্কার'.repeat(20) } });
  c.say({ u: '/api/close', b: { key: 'x' } }); c.say({ u: '/api/off' }); c.say({ u: 'constructor' }); await nap(60);
  assert.equal(a.did.length, 62); assert.deepEqual(a.did.slice(0, 60).map(x => x[1].x), [...Array(60)].map((_, i) => i + 1)); assert.equal(a.did[60][1].button, 'left'); assert.equal(a.did[61][1].text, 'নমস্কার'.repeat(20));
  const half = c.raw(1, '{"u":"/api/mouse","b":{"x":9}}'); c.s.write(half.subarray(0, 9)); await nap(20); c.s.write(half.subarray(9)); await nap(30); assert.equal(a.did.at(-1)[1].x, 9); a.close(); });
test('a held button is let go when the line drops', async () => { const a = await up(), c = await a.open(); a.lock.choose(a.me, '4821'); c.say({ u: '/api/mouse', b: { button: 'left', how: 'down' } }); await nap(30); c.s.destroy(); await nap(40);
  assert.deepEqual(a.did.map(x => x[1].how), ['down', 'up']); a.close(); });
test('pictures flow, wait for a slow device, get smaller for it, and stop when not looked at', async () => { const a = await up(), c = await a.open(), pics = () => c.got.filter(g => g[0] === 2).length;
  c.say({ see: true }); await nap(150); assert.equal(pics(), 3, 'no more than three on the way'); await nap(120); c.say({ got: 1 }); await nap(60); assert.equal(pics(), 4); assert.deepEqual([...new Set(a.asked)], [960, 640]);
  a.obs.still = true; for (let i = 0; i < 4; i++) c.say({ got: 1 }); await nap(150); const n = pics(); await nap(100); assert.ok(pics() - n <= 1, 'an unchanged picture is not sent again');
  a.obs.still = false; c.say({ see: false }); await nap(60); const m = a.asked.length; await nap(100); assert.equal(a.asked.length, m); a.close(); });
test('broken messages end the line; removing the device does too', async () => { const a = await up(); for (const bad of [c => c.raw(1, '{}', false), c => c.raw(1, 'not json'), () => Buffer.from([0x81, 0xff, 0, 0, 0, 0, 0, 0, 0, 9])]) { const c = await a.open(); c.s.write(bad(c)); await nap(30); assert.ok(c.shut); }
  a.close(); });
test('problems are told once, not for every movement', async () => { const a = await up(), c = await a.open(); a.lock.choose(a.me, '4821'); a.laptop.fail = 'Windows blocked that.'; for (let i = 0; i < 30; i++) c.say({ u: '/api/mouse', b: { x: 1 } }); await nap(50); assert.deepEqual(c.got, [[1, '{"error":"Windows blocked that."}']]); a.close(); });
test('the preview backs off if OBS falls behind while recording', () => { const o = new Obs({}); o.strain({ renderSkippedFrames: 5, outputSkippedFrames: 0 }, false); assert.equal(o.rate().gap, 33); o.s.recording = true; o.shotAt = Date.now(); o.strain({ renderSkippedFrames: 6, outputSkippedFrames: 0 }, true); assert.equal(o.rate().gap, 66);
  o.strain({ renderSkippedFrames: 6, outputSkippedFrames: 9 }, true); assert.equal(o.rate().gap, 1000); o.strain({ renderSkippedFrames: 6, outputSkippedFrames: 9 }, false); o.s.recording = false; assert.equal(o.rate().gap, 33); });
test('OBS is found in the usual folder, where its installer says, in Steam, or not at all', async () => { const { findObs } = await import('../obs.mjs'), is = p => x => x === p, D = 'D:\\Apps\\obs-studio\\bin\\64bit\\obs64.exe', S = 'E:\\Steam\\steamapps\\common\\OBS Studio\\bin\\64bit\\obs64.exe';
  assert.match(findObs(() => '', () => true), /obs-studio\\bin\\64bit\\obs64\.exe$/); assert.equal(findObs(k => /Steam/.test(k) ? '' : '\r\nHKEY_LOCAL_MACHINE\\SOFTWARE\\OBS Studio\r\n    (Default)    REG_SZ    D:\\Apps\\obs-studio\r\n', is(D)), D);
  assert.equal(findObs(k => /Steam/.test(k) ? '    InstallLocation    REG_SZ    E:\\Steam\\steamapps\\common\\OBS Studio\r\n' : '', is(S)), S); assert.equal(findObs(() => '', () => false), null); });
test('without OBS the rest still works, and recording says why', async () => { const o = new Obs({ exePath: null }); assert.equal(o.state().installed, false); assert.equal(new Obs({ exePath: 'x' }).state().installed, true); });
test('the computer\u2019s screen needs the PIN, stops when left, and never mixes with the OBS picture', async () => { const a = await up(), c = await a.open(), said = () => c.got.filter(g => g[0] === 1).map(g => JSON.parse(g[1]));
  c.say({ see: { screen: 0 } }); await nap(50); assert.deepEqual(said(), [{ locked: true }]); assert.equal(a.asked.length, 0); assert.equal(a.frames.length, 0);
  a.lock.choose(a.me, '4821'); c.say({ see: { screen: 1 } }); await nap(120); assert.ok(a.frames.length); assert.ok(a.frames.every(f => f[0] === 1)); assert.equal(a.asked.length, 0); assert.deepEqual(said().at(-1), { now: 1 });
  c.say({ see: { screen: -1 } }); await nap(60); const n = a.frames.length; await nap(100); assert.equal(a.frames.length, n); a.laptop.locked = true; c.say({ see: { screen: 0 } }); await nap(60); assert.equal(a.frames.length, n, 'nothing while the computer is locked'); a.close(); });
