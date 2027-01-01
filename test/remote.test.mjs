import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { Auth } from '../auth.mjs';
import { authString, Obs } from '../obs.mjs';
import { Power } from '../power.mjs';
import { createApp, onOwnNetwork } from '../server.mjs';

const tmp = () => path.join(mkdtempSync(path.join(os.tmpdir(), 'obsr-')), 'phones.json');
class FakeObs extends EventEmitter { calls = []; state() { return { obs: 'open', recording: false, scenes: [], ms: 0 }; }
  async startRecording() { this.calls.push('start'); } async stopRecording() { this.calls.push('stop'); } async open() {} async setScene() { throw new Error('That scene no longer exists.'); }
  watching = []; watch(n) { this.watching.push(n); } async frame() { return Buffer.from([255, 216, 255]); } async setDevice(i, id) { this.calls.push(`${i}>${id}`); } async restartCamera() { this.calls.push('restart'); } async unmute(i) { this.calls.push('unmute ' + i); } }
async function up() {
  const obs = new FakeObs(), auth = new Auth(tmp()); const power = new Power({ obs, wait: 20, clear: 40, off: async () => { obs.calls.push('off'); } }); const srv = createApp({ obs, power, auth, port: 1 });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const ask = (method, url, { headers = {}, body } = {}) => new Promise((ok, no) => { const r = http.request({ port, host: '127.0.0.1', method, path: url, headers: { host: 'localhost:' + port, ...(method === 'POST' && { 'x-obs-remote': '1' }), ...headers } }, res => { let b = ''; res.on('data', d => b += d); res.on('end', () => ok({ status: res.statusCode, body: b, headers: res.headers })); }); r.on('error', no); r.end(body && JSON.stringify(body)); });
  return { obs, auth, ask, port, close: () => { srv.closeAllConnections(); srv.close(); } };
}
test('nothing works before pairing', async () => { const a = await up();
  for (const [m, u] of [['GET', '/api/state'], ['GET', '/api/events'], ['POST', '/api/start'], ['POST', '/api/stop'], ['POST', '/api/scene'], ['POST', '/api/open'], ['POST', '/api/off'], ['GET', '/api/frame'], ['POST', '/api/device'], ['POST', '/api/restart-camera'], ['POST', '/api/unmute']]) assert.equal((await a.ask(m, u)).status, 401, u);
  assert.deepEqual(a.obs.calls, []); a.close(); });
test('pair, start, stop, then remove the phone', async () => { const a = await up();
  const { pin } = JSON.parse((await a.ask('GET', '/pair/state')).body);
  const r = await a.ask('POST', '/api/pair', { body: { pin, name: 'P' } }); assert.equal(r.status, 200);
  const sc = r.headers['set-cookie'][0]; assert.match(sc, /HttpOnly; SameSite=Strict/); const headers = { cookie: sc.split(';')[0] };
  assert.ok(!readFileSync(a.auth.file, 'utf8').includes(headers.cookie.split('=')[1]), 'key must not be stored in plain text');
  assert.equal((await a.ask('POST', '/api/start', { headers })).status, 200); assert.equal((await a.ask('POST', '/api/stop', { headers })).status, 200);
  assert.deepEqual(a.obs.calls, ['start', 'stop']);
  assert.equal((await a.ask('POST', '/api/scene', { headers, body: { name: 'x' } })).status, 409);
  assert.equal((await a.ask('POST', '/api/pair', { body: { pin } })).status, 403, 'PIN works once');
  a.auth.remove(a.auth.phones[0].id); assert.equal((await a.ask('GET', '/api/state', { headers })).status, 401); a.close(); });
test('other sites and unknown names are refused', async () => { const a = await up();
  assert.equal((await a.ask('GET', '/', { headers: { host: 'evil.example' } })).status, 421);
  assert.equal((await a.ask('POST', '/api/start', { headers: { origin: 'http://evil.example' } })).status, 403);
  assert.equal((await a.ask('POST', '/api/start', { headers: { 'x-obs-remote': '0' } })).status, 403);
  assert.equal((await a.ask('GET', '/pair/state', { headers: { host: os.hostname() + '.local' } })).status, 403); a.close(); });
test('five wrong PINs lock pairing, and PINs expire', () => { let t = 1e6; const a = new Auth(tmp(), () => t); const pin = a.currentPin(), bad = pin === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++) assert.ok(a.pair(bad).error); assert.equal(a.currentPin(), null); assert.ok(a.pair(pin).error);
  t += 61e3; const p2 = a.currentPin(); assert.ok(p2); t += 11 * 60e3; assert.match(a.pair(p2).error, /expired/); assert.ok(a.pair(a.currentPin()).token); });
test('only this network is accepted', () => { const n = [{ address: '192.168.1.5', netmask: '255.255.255.0' }];
  assert.ok(onOwnNetwork('::ffff:192.168.1.77', n)); assert.ok(onOwnNetwork('127.0.0.1', n)); assert.ok(!onOwnNetwork('192.168.2.7', n)); assert.ok(!onOwnNetwork('8.8.8.8', n)); assert.ok(!onOwnNetwork('fe80::1', n)); });
test('OBS login string has the documented shape', () => { assert.equal(authString('a', 'b', 'c').length, 44); assert.notEqual(authString('a', 'b', 'c'), authString('a', 'b', 'd')); });
test('a double tap runs one job', async () => { const o = new Obs({}); let n = 0; const slow = () => new Promise(r => setTimeout(() => { n++; r(); }, 30)); const p = o.run('starting', slow); await assert.rejects(o.run('starting', slow)); await p; assert.equal(n, 1); await o.run('x', slow); assert.equal(n, 2); });
const nap = ms => new Promise(r => setTimeout(r, ms));
test('a paired phone can turn the laptop off, once', async () => { const a = await up(); const { token } = a.auth.pair(a.auth.currentPin(), 'P'), headers = { cookie: 'obsremote=' + token };
  const r = await a.ask('POST', '/api/off', { headers }); assert.equal(r.status, 200); assert.equal(JSON.parse(r.body).power, 'off');
  assert.deepEqual(a.obs.calls, [], 'the phone hears back first'); assert.equal((await a.ask('POST', '/api/off', { headers })).status, 409);
  await nap(120); assert.deepEqual(a.obs.calls, ['off']); assert.equal(JSON.parse((await a.ask('GET', '/api/state', { headers })).body).power, '', 'normal again after waking'); a.close(); });
test('a recording is saved before turning off', async () => { const calls = []; const mk = stop => new Power({ wait: 5, clear: 5, off: async () => calls.push('off'), obs: { state: () => ({ recording: true }), stopRecording: stop } });
  await mk(async () => { await nap(20); calls.push('saved'); }).turnOff(); await nap(40); assert.deepEqual(calls, ['saved', 'off']);
  calls.length = 0; const p = mk(async () => { throw new Error('x'); }); await assert.rejects(p.turnOff(), /could not be saved/); await nap(30); assert.deepEqual(calls, []); assert.equal(p.state, ''); });
test('a refused power-off is reported', async () => { const p = new Power({ wait: 1, clear: 60, off: async () => { throw new Error('no'); }, obs: { state: () => ({}) } }); await p.turnOff(); await nap(25); assert.equal(p.state, 'failed'); await nap(80); assert.equal(p.state, ''); });

// A pretend OBS: two cameras and a microphone. `stuck` makes the picture stand still until the camera is reopened.
function pretend(opts = {}) {
  const o = new Obs({ pace: .04 }), cam = (n, u) => ({ itemName: n, itemValue: `${n}:\\\\?\\usb#22${u}`, itemEnabled: true }), w = o.world = { cams: [cam('Owl', 'a'), cam('HP', 'b')], stuck: false, n: 0, needsSwap: false, muted: true, sent: [], mic: 'm1', ...opts };
  w.settings = { video_device_id: w.cams[0].itemValue, res_type: 1, resolution: '1920x1080' };
  Object.assign(o.s, { scene: 'S', obs: 'open' }); o.ready = true; o.watchers = 1;
  o.raw = async (t, d) => { w.sent.push([t, d]); switch (t) {
    case 'GetInputList': return { inputs: [{ inputName: 'Webcam', unversionedInputKind: 'dshow_input' }, { inputName: 'Mic', unversionedInputKind: 'wasapi_input_capture' }] };
    case 'GetSceneItemList': return { sceneItems: w.noCam ? [] : [{ sourceName: 'Webcam', inputKind: 'dshow_input', sceneItemEnabled: true }] };
    case 'GetInputSettings': return { inputSettings: d.inputName === 'Mic' ? { device_id: w.mic } : { ...w.settings } };
    case 'GetInputMute': return { inputMuted: w.muted }; case 'SetInputMute': w.muted = d.inputMuted; return {};
    case 'GetInputPropertiesListPropertyItems': return { propertyItems: d.inputName === 'Mic' ? [{ itemName: 'One', itemValue: 'm1', itemEnabled: true }, { itemName: 'Two', itemValue: 'm2', itemEnabled: true }] : w.cams };
    case 'SetInputSettings': if (d.inputName === 'Mic') w.mic = d.inputSettings.device_id; else { const was = w.settings.video_device_id; Object.assign(w.settings, d.inputSettings); if (!w.needsSwap || was !== w.settings.video_device_id) w.stuck = false; } return {};
    case 'GetSourceScreenshot': if (w.picky && w.settings.video_device_id === w.cams[1].itemValue && w.settings.res_type) throw new Error('no texture'); return { imageData: 'data:image/jpg;base64,' + Buffer.from('p' + (w.stuck ? 0 : ++w.n)).toString('base64') };
  } throw new Error(t); };
  return o; }
const sets = o => o.world.sent.filter(x => x[0] === 'SetInputSettings').map(x => x[1].inputSettings);
test('a frozen camera is noticed, and restarting brings it back', async () => { const o = pretend(); await o.refreshDevices(); for (let i = 0; i < 6; i++) await o.look(); assert.equal(o.s.camera.state, '');
  o.world.stuck = true; for (let i = 0; i < 5; i++) await o.look(); assert.equal(o.s.camera.state, 'frozen');
  await o.restartCamera(); assert.equal(sets(o).length, 1, 'reopening was enough'); assert.equal(o.s.camera.state, ''); assert.equal(o.s.fixing, ''); });
test('restarting goes by way of another camera when it has to, and ends on the first', async () => { const o = pretend({ stuck: true, needsSwap: true }); await o.refreshDevices(); await o.restartCamera();
  assert.deepEqual(sets(o).map(x => x.video_device_id[0]), ['O', 'H', 'O']); assert.equal(o.s.camera.name, 'Owl'); });
test('an unplugged camera is reported, and found again in another port', async () => { const o = pretend(); const all = o.world.cams; o.world.cams = [all[1]]; await o.refreshDevices(true); assert.equal(o.s.camera.state, 'missing'); await assert.rejects(o.restartCamera(), /isn’t connected/); assert.equal(sets(o).length, 0);
  o.world.cams = [{ ...all[0], itemValue: 'Owl:\\\\?\\usb#22NEW' }, all[1]]; await o.refreshDevices(true); assert.equal(o.s.camera.found, 'Owl:\\\\?\\usb#22NEW'); await o.restartCamera(); assert.equal(o.world.settings.video_device_id, 'Owl:\\\\?\\usb#22NEW'); });
test('each camera keeps its own format', async () => { const o = pretend({ picky: true }); await o.refreshDevices(); const [a, b] = o.world.cams.map(x => x.itemValue);
  await o.setDevice('Webcam', b); assert.equal(o.world.settings.res_type, 0); await o.setDevice('Webcam', a); assert.equal(o.world.settings.res_type, 1); assert.equal(o.world.settings.resolution, '1920x1080'); });
test('microphone: switch, unmute, and nothing unknown is accepted', async () => { const o = pretend({ noCam: true }); await o.refreshDevices(); assert.equal(o.s.camera, null);
  await assert.rejects(o.setDevice('Mic', 'nope')); await assert.rejects(o.setDevice('Other', 'm2')); assert.equal(sets(o).length, 0); await assert.rejects(o.unmute('Other'));
  await o.setDevice('Mic', 'm2'); assert.equal(o.s.sounds[0].device, 'm2'); await o.unmute('Mic'); assert.equal(o.s.sounds[0].muted, false); });
test('sound levels: loud, silent and dead', () => { const o = new Obs({}), got = []; o.s.sounds = [{ input: 'A' }, { input: 'B' }, { input: 'C' }]; o.on('levels', l => got.push(l)); const m = v => ({ inputName: 'A', inputLevelsMul: [[0, v, 0]] });
  o.onLevels([m(0.1), { inputName: 'B', inputLevelsMul: [[0, 0, 0]] }]); o.onLevels([m(0.01), { inputName: 'B', inputLevelsMul: [[0, 0, 0]] }, { inputName: 'C', inputLevelsMul: [] }]); assert.deepEqual(got, [{ A: -20, B: -100, C: null }]); });
test('recording can be stopped while a camera restarts', async () => { const o = pretend(); let go; const p = o.fix('restart', () => new Promise(r => go = r)); await assert.rejects(o.fix('camera', async () => {}), /Still changing/); let ran = false; await o.run('stopping', async () => { ran = true; }); assert.ok(ran); go(); await p; assert.equal(o.s.fixing, ''); });
test('the page gets the picture, and levels are only read while a phone is open', async () => { const a = await up(); const { token } = a.auth.pair(a.auth.currentPin(), 'P'), headers = { cookie: 'obsremote=' + token };
  const f = await a.ask('GET', '/api/frame', { headers }); assert.equal(f.status, 200); assert.equal(f.headers['content-type'], 'image/jpeg');
  await a.ask('POST', '/api/device', { headers, body: { input: 'Mic', id: 'x' } }); await a.ask('POST', '/api/restart-camera', { headers }); await a.ask('POST', '/api/unmute', { headers, body: { input: 'Mic' } }); assert.deepEqual(a.obs.calls, ['Mic>x', 'restart', 'unmute Mic']);
  const got = await new Promise((ok, no) => { const r = http.get({ port: a.port, host: '127.0.0.1', path: '/api/events', headers: { host: 'localhost:' + a.port, ...headers } }, res => { let b = ''; res.on('data', d => { b += d; if (!b.includes('event: levels')) return a.obs.emit('levels', { Mic: -20 }); r.destroy(); ok(b); }); }); r.on('error', e => e.code !== 'ECONNRESET' && no(e)); });
  assert.match(got, /event: levels\ndata: \{"Mic":-20\}/); await nap(50); assert.deepEqual(a.obs.watching, [1, 0]); a.close(); });
