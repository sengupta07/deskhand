import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { Auth } from '../auth.mjs';
import { Lock } from '../lock.mjs';
import { Power } from '../power.mjs';
import { createApp, addresses } from '../server.mjs';
// Asks through this computer's own network address, so the helper sees a device on the Wi-Fi and not the computer itself.
const LAN = addresses().find(a => !/vEthernet|virtual|vmware|wsl/i.test(a.name))?.address, skip = !LAN && 'no network';
async function up() {
  const d = mkdtempSync(path.join(os.tmpdir(), 'obsp-')), auth = new Auth(path.join(d, 'p')), lock = new Lock(path.join(d, 'l')), obs = Object.assign(new EventEmitter(), { state: () => ({ obs: 'open' }), watch() {} }), laptop = Object.assign(new EventEmitter(), { call: async () => true });
  const srv = createApp({ obs, auth, lock, laptop, port: 1, power: new Power({ obs }), share: {}, later: Object.assign(new EventEmitter(), { state: () => null }), favourites: path.join(d, 'f') }); await new Promise(r => srv.listen(0, '0.0.0.0', r)); const port = srv.address().port;
  const ask = (where, method, url, body, cookie = '') => new Promise(ok => { const r = http.request({ host: where, port, method, path: url, agent: false, headers: { host: `${where}:${port}`, ...(method === 'POST' && { 'x-obs-remote': '1' }), cookie } }, x => { let b = ''; x.on('data', c => b += c); x.on('end', () => { let j = null; try { j = JSON.parse(b); } catch {} ok({ status: x.statusCode, body: b, j, cookie: x.headers['set-cookie']?.[0].split(';')[0] }); }); }); r.on('error', e => ok({ status: 0, code: e.code })); r.end(body && JSON.stringify(body)); });
  const wifi = (...a) => ask(LAN, ...a), here = (...a) => ask('127.0.0.1', ...a); return { auth, lock, wifi, here, port, close: () => { srv.closeAllConnections(); srv.close(); } };
}
const URLS = [['GET', '/'], ['GET', '/app.js'], ['GET', '/icon-192.png'], ['GET', '/manifest.webmanifest'], ['GET', '/api/ping'], ['GET', '/api/state'], ['GET', '/pair'], ['GET', '/pair/state'], ['POST', '/api/pair'], ['POST', '/pair/open'], ['POST', '/pair/remove'], ['GET', '/nothing']];
test('a stranger on the Wi-Fi gets no answer at all, the owner’s phone does', { skip }, async () => { const a = await up(); for (const [m, u] of URLS) assert.equal((await a.wifi(m, u)).status, 0, 'before pairing ' + u);
  const { pin } = (await a.here('GET', '/pair/state')).j; assert.equal((await a.wifi('GET', '/')).status, 200, 'the page opens while pairing'); assert.equal((await a.wifi('GET', '/pair/state')).status, 403); const r = await a.wifi('POST', '/api/pair', { pin, name: 'Mine' }); assert.equal(r.status, 200);
  for (const [m, u] of URLS) assert.equal((await a.wifi(m, u)).status, 0, 'after pairing ' + u); assert.equal((await a.wifi('GET', '/api/ping', null, r.cookie)).j.host, os.hostname().toLowerCase()); assert.equal((await a.wifi('GET', '/', null, r.cookie)).status, 200); assert.equal((await a.wifi('GET', '/api/state', null, r.cookie + 'x')).status, 0);
  const raw = await new Promise(ok => { const s = net.connect(a.port, LAN); let b = ''; s.on('data', d => b += d); s.on('error', () => {}); s.on('close', () => ok(b)); s.write(`GET /api/live HTTP/1.1\r\nHost: ${LAN}:${a.port}\r\nOrigin: http://${LAN}:${a.port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`); }); assert.equal(raw, ''); a.close(); });
test('a second phone needs the owner’s PIN on the computer, and takes the first one’s place', { skip }, async () => { const a = await up(); let s = (await a.here('GET', '/pair/state')).j; const one = (await a.wifi('POST', '/api/pair', { pin: s.pin, name: 'One' })).cookie;
  s = (await a.here('GET', '/pair/state')).j; assert.deepEqual([s.open, s.pin, s.link, s.qr], [false, null, '', '']); assert.equal((await a.here('POST', '/api/pair', { pin: '000000' })).status, 403); assert.equal((await a.here('POST', '/pair/open', { pin: '4821' })).status, 403, 'no PIN chosen yet');
  await a.wifi('POST', '/api/pin', { pin: '4821' }, one); assert.equal((await a.here('POST', '/pair/open', { pin: '1111' })).status, 403); assert.equal((await a.here('GET', '/pair/state')).j.pin, null); assert.equal((await a.here('POST', '/pair/open', { pin: '4821' })).status, 200); assert.equal(a.lock.isOpen('pairing'), false);
  s = (await a.here('GET', '/pair/state')).j; assert.match(s.pin, /^\d{6}$/); const two = (await a.wifi('POST', '/api/pair', { pin: s.pin, name: 'Two' })).cookie; assert.equal(a.auth.phones.length, 1); assert.equal((await a.wifi('GET', '/api/state', null, one)).status, 0); assert.equal((await a.wifi('GET', '/api/state', null, two)).status, 200); assert.equal((await a.here('GET', '/pair/state')).j.open, false, 'closed again'); a.close(); });
test('removing the phone also clears its PIN, and guesses are limited', { skip }, async () => { const a = await up(), s = (await a.here('GET', '/pair/state')).j, c = (await a.wifi('POST', '/api/pair', { pin: s.pin })).cookie; await a.wifi('POST', '/api/pin', { pin: '4821' }, c); for (let i = 0; i < 5; i++) await a.here('POST', '/pair/open', { pin: '0000' }); assert.match((await a.here('POST', '/pair/open', { pin: '4821' })).j.error, /Too many/);
  const open = http.get({ host: LAN, port: a.port, path: '/api/events', agent: false, headers: { host: `${LAN}:${a.port}`, cookie: c } }); await new Promise(r => open.on('response', x => { x.resume(); r(); })); open.on('error', () => {}); assert.equal((await a.here('POST', '/pair/remove', {})).status, 200); assert.equal((await a.wifi('GET', '/api/state', null, c)).status, 0); const n = (await a.here('GET', '/pair/state')).j; assert.deepEqual([n.open, n.lock, n.phones.length], [true, false, 0]); a.close(); });
