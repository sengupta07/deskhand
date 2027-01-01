// Talks to OBS through its built-in remote control (obs-websocket 5), on this computer only.
import { EventEmitter } from 'node:events';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { spawn, execFile, execFileSync } from 'node:child_process';
import path from 'node:path';
import { brightest } from './png.mjs';

const sha = s => createHash('sha256').update(s).digest('base64');
export const authString = (password, salt, challenge) => sha(sha(password + salt) + challenge);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const EVENTS = 1 | 4 | 8 | 64 | 128; // general, scenes, inputs, outputs, scene items
const METERS = 1 << 16; // sound levels, 20 times a second, so only while a phone is looking
// Where OBS is on this computer: the usual folder, where its installer says, or Steam's copy.
export function findObs(ask = k => { try { return execFileSync('reg.exe', ['query', k, '/reg:64', '/s'], { windowsHide: true, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return ''; } }, there = existsSync) {
  const exe = d => path.win32.join(d, 'bin', '64bit', 'obs64.exe'), usual = exe(path.win32.join(process.env.ProgramFiles ?? 'C:\\Program Files', 'obs-studio')); if (there(usual)) return usual;
  const at = [ask('HKLM\\SOFTWARE\\OBS Studio').match(/REG_SZ\s+([A-Z]:\\.+)/i)?.[1], ask('HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Steam App 1905180').match(/InstallLocation\s+REG_SZ\s+(.+)/i)?.[1]];
  return at.filter(Boolean).map(d => exe(d.trim())).find(p => there(p)) ?? null;
}
const SCREEN = 'monitor_capture', CAMERA = 'dshow_input', SOUND = { wasapi_input_capture: 'mic', wasapi_output_capture: 'laptop' };
const FORMAT = ['res_type', 'resolution', 'last_resolution', 'frame_interval', 'video_format'];
const cameraName = id => (id ?? '').split(':\\\\')[0].replace(/#3A/g, ':').replace(/#22/g, '#');

const SPARE = 'Deskhand temporary'; // a profile that only exists for a moment, see reloadOutputs
export class Obs extends EventEmitter {
  constructor({ configPath, exePath, formatsPath, wishPath, pace = 1, log = () => {} }) { // pace: tests shorten the waits
    super();
    Object.assign(this, { configPath, exePath, formatsPath, wishPath, pace, log });
    this.watchers = 0; this.black = 0; this.eye = { print: null, same: 0 }; this.peaks = {}; this.meterTurn = 0; this.lists = {};
    try { this.formats = JSON.parse(readFileSync(formatsPath, 'utf8')); } catch { this.formats = {}; }
    this.wish = { replay: false, seconds: 30 }; try { Object.assign(this.wish, JSON.parse(readFileSync(wishPath, 'utf8'))); } catch {} this.limit = null;
    this.ready = false; this.pending = new Map(); this.nextId = 1; this.job = null;
    this.s = { obs: 'closed', recording: false, paused: false, ms: 0, at: Date.now(), scene: '', scenes: [], busy: '', lastFile: '', freeGB: null, camera: null, screen: null, sounds: [], fixing: '', replay: false, clip: '', marks: [] };
  }
  start() {
    this.connect();
    this.timers = [setInterval(() => this.connect(), 2000), setInterval(() => this.poll(), 2000), setInterval(() => this.look(), 1000),
      setInterval(() => { if (this.watchers && !this.s.recording) this.refreshDevices(true); }, 30000), setInterval(() => this.late(), 500)];
  }
  stop() { this.timers?.forEach(clearInterval); this.ws?.close(); }
  set(patch) { Object.assign(this.s, patch); this.emit('state', this.state()); }
  state() {
    const { at, ms, ...rest } = this.s;
    const live = rest.recording && !rest.paused ? Date.now() - at : 0;
    return { ...rest, ms: ms + live, installed: !!this.exePath || this.ready, seconds: this.wish.seconds, waits: this.wish.replay && !this.ready, stop: this.limit && { minutes: this.limit.minutes, left: this.limit.at === null ? null : Math.max(0, this.limit.at - ms - live) } };
  }
  config() { if (!existsSync(this.configPath)) throw new Error('OBS has never been opened here. Open it once on the computer, close it, then run Set up again.'); return JSON.parse(readFileSync(this.configPath, 'utf8').replace(/^\uFEFF/, '')); }

  connect() {
    if (this.ws) return;
    let c; try { c = this.config(); } catch { return; }
    if (!c.server_enabled) return;
    const ws = this.ws = new WebSocket(`ws://127.0.0.1:${c.server_port}`);
    const gone = () => {
      if (this.ws !== ws) return;
      this.ws = null; const was = this.ready; this.ready = false;
      for (const p of this.pending.values()) p.reject(new Error('OBS closed before it answered.'));
      this.pending.clear();
      if (was) this.set({ obs: 'closed', recording: false, paused: false, ms: 0, scenes: [], scene: '', camera: null, screen: null, sounds: [], replay: false });
    };
    ws.onclose = gone; ws.onerror = gone;
    ws.onmessage = ev => {
      const { op, d } = JSON.parse(ev.data);
      if (op === 0) ws.send(JSON.stringify({ op: 1, d: { rpcVersion: 1, eventSubscriptions: EVENTS,
        ...(d.authentication && { authentication: authString(c.server_password, d.authentication.salt, d.authentication.challenge) }) } }));
      else if (op === 2) { if (!this.ready) this.onReady(); } // also the answer to subscribe()
      else if (op === 5) this.onEvent(d.eventType, d.eventData ?? {});
      else if (op === 7) {
        const p = this.pending.get(d.requestId); if (!p) return;
        this.pending.delete(d.requestId);
        if (d.requestStatus.result) p.resolve(d.responseData ?? {});
        else p.reject(Object.assign(new Error(d.requestStatus.comment || `OBS refused ${d.requestType}.`), { code: d.requestStatus.code }));
      }
    };
  }
  raw(type, data) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) return reject(new Error('OBS is not open.'));
      const id = String(this.nextId++);
      const t = setTimeout(() => { this.pending.delete(id); reject(new Error('OBS did not answer.')); }, 8000);
      this.pending.set(id, { resolve: v => { clearTimeout(t); resolve(v); }, reject: e => { clearTimeout(t); reject(e); } });
      this.ws.send(JSON.stringify({ op: 6, d: { requestType: type, requestId: id, requestData: data } }));
    });
  }
  async call(type, data) { // 207 = OBS is still loading
    for (let i = 0; ; i++) {
      try { return await this.raw(type, data); }
      catch (e) { if (e.code !== 207 || i > 40) throw e; await sleep(500); }
    }
  }
  async onReady() {
    try {
      await this.refreshScenes();
      await this.refreshRecord();
      this.ready = true; this.log('connected to OBS');
      this.set({ obs: 'open' });
      if (this.watchers) { this.subscribe(); this.refreshDevices(true); }
      await this.ownProfile().catch(e => this.log('profile: ' + e.message));
      const on = await this.raw('GetReplayBufferStatus').then(r => r.outputActive, () => null);
      if (on) this.set({ replay: true }); else if (on === false && this.wish.replay) await this.call('StartReplayBuffer').catch(e => this.log('instant replay: ' + e.message));
    } catch (e) { this.log('OBS connected but not usable: ' + e.message); this.ws?.close(); }
  }
  async refreshScenes() {
    const r = await this.call('GetSceneList');
    Object.assign(this.s, { scene: r.currentProgramSceneName ?? '', scenes: r.scenes.map(x => x.sceneName).reverse() });
  }
  async refreshRecord() {
    const [r, st] = await Promise.all([this.call('GetRecordStatus'), this.call('GetStats')]); this.strain(st, r.outputActive);
    Object.assign(this.s, { recording: r.outputActive, paused: r.outputPaused, ms: r.outputDuration, at: Date.now(), freeGB: Math.round(st.availableDiskSpace / 102.4) / 10 });
    return r;
  }
  async poll() { if (!this.ready) return; try { await this.refreshRecord(); this.set({}); } catch {} }
  onEvent(type, d) {
    if (type === 'InputVolumeMeters') return this.onLevels(d.inputs);
    if (type === 'RecordStateChanged') {
      const st = d.outputState;
      if (st === 'OBS_WEBSOCKET_OUTPUT_STARTED') { if (this.limit) this.limit.at = this.limit.minutes * 60e3; this.beside = false; this.set({ recording: true, paused: false, ms: 0, at: Date.now(), lastFile: '', marks: [] }); }
      if (st === 'OBS_WEBSOCKET_OUTPUT_STOPPED') { this.limit = null; this.note(d.outputPath); this.set({ recording: false, paused: false, ms: 0, lastFile: d.outputPath ? path.win32.basename(d.outputPath) : '' }); }
      if (/PAUSED|RESUMED/.test(st)) this.poll();
    } else if (type === 'ReplayBufferStateChanged') {
      if (/STARTED|STOPPED/.test(d.outputState)) this.set({ replay: /STARTED/.test(d.outputState) });
    } else if (type === 'ReplayBufferSaved') { const clip = path.win32.basename(String(d.savedReplayPath ?? '').replace(/\//g, '\\')); this.set({ clip }); this.emit('clip', clip);
    } else if (/^(CurrentProgramScene|SceneList|SceneName|SceneCreated|SceneRemoved)/.test(type)) {
      this.refreshScenes().then(() => { this.set({}); return this.refreshDevices(); }).catch(() => {});
    } else if (/^Input(Created|Removed|NameChanged|SettingsChanged|MuteStateChanged)$|^SceneItem(Created|Removed|EnableStateChanged)$/.test(type)) {
      clearTimeout(this.soon); this.soon = setTimeout(() => this.refreshDevices(), 200); this.soon.unref?.();
    }
  }

  // One job at a time, so a double tap can't start twice.
  run(label, fn) {
    if (this.job) return Promise.reject(new Error('Still working on the last tap.'));
    this.set({ busy: label });
    this.job = fn().finally(() => { this.job = null; this.set({ busy: '' }); });
    return this.job;
  }
  isRunning() { // matched by full path: another app on this computer also ships an obs64.exe
    return new Promise(res => execFile('powershell.exe', ['-NoProfile', '-Command',
      'Get-Process obs64 -ErrorAction Ignore | ForEach-Object { $_.Path }'], { windowsHide: true, timeout: 15000 },
      (_e, out) => res(String(out).toLowerCase().includes(this.exePath.toLowerCase()))));
  }
  launch() {
    const p = spawn(this.exePath, ['--minimize-to-tray'], { cwd: path.dirname(this.exePath), detached: true, stdio: 'ignore' });
    p.on('error', e => this.log('could not open OBS: ' + e.message)); p.unref();
  }
  async ensureOpen() {
    if (this.ready) return;
    this.exePath ??= findObs(); if (!this.exePath) throw new Error('OBS isn’t installed on the computer.');
    if (!this.config().server_enabled) throw new Error('Remote control is switched off in OBS. On the computer: Tools, WebSocket Server Settings, Enable.');
    const already = await this.isRunning();
    if (this.ready) return;
    if (!already) { this.log('opening OBS'); this.launch(); }
    const end = Date.now() + (already ? 8000 : 45000);
    while (Date.now() < end) { if (this.ready) return; await sleep(200); }
    throw new Error(already ? 'OBS is open but not answering. Close it on the computer and try again.'
      : 'OBS is not answering. It may be showing a message on the computer.');
  }
  open() { return this.run('opening', () => this.ensureOpen()); }
  // quit(path) asks the program itself to close. Instant replay is stopped first, or OBS would stop to ask on the computer. It comes back with OBS.
  close(quit) {
    return this.run('closing', async () => {
      if (this.ready) {
        const [rec, live, cam] = await Promise.all([this.call('GetRecordStatus'), this.call('GetStreamStatus'), this.raw('GetVirtualCamStatus').catch(() => ({}))]);
        if (rec.outputActive) throw new Error('OBS is recording. Stop that first.'); if (live.outputActive) throw new Error('OBS is streaming. Stop that first.'); if (cam.outputActive) throw new Error('OBS’s virtual camera is in use. Stop that first.');
        if (await this.raw('GetReplayBufferStatus').then(r => r.outputActive, () => false)) { await this.call('StopReplayBuffer'); await this.until(async () => !(await this.raw('GetReplayBufferStatus')).outputActive, 5000); }
      }
      const r = await quit(this.exePath); if (!r.closed) throw new Error('OBS didn’t close. It may be asking something on the computer.'); this.log('OBS closed');
      await this.until(() => !this.ready, 3000);
    });
  }
  startRecording() {
    return this.run('starting', async () => {
      await this.ensureOpen();
      if ((await this.refreshRecord()).outputActive) return;
      await this.call('StartRecord');
      // Only believe it once OBS reports recorded time.
      for (let i = 0; i < 40; i++) { const r = await this.refreshRecord(); if (r.outputActive && r.outputDuration > 0) { this.log('recording started'); return; } await sleep(250); }
      throw new Error('OBS did not start recording. Check OBS on the computer.');
    });
  }
  stopRecording() {
    return this.run('stopping', async () => {
      if (!this.ready) throw new Error('OBS is not open.');
      if (!(await this.refreshRecord()).outputActive) return;
      const r = await this.call('StopRecord');
      for (let i = 0; i < 80; i++) { if (!(await this.refreshRecord()).outputActive) { if (r.outputPath) this.s.lastFile = path.win32.basename(r.outputPath); this.log('recording stopped'); return; } await sleep(250); }
      throw new Error('OBS has not finished saving. Check OBS on the computer.');
    });
  }
  setScene(name) {
    return this.run('scene', async () => {
      if (!this.s.scenes.includes(name)) throw new Error('That scene no longer exists.');
      await this.call('SetCurrentProgramScene', { sceneName: name }); this.s.scene = name;
    });
  }

  // Instant replay: OBS keeps the last part in memory all the time, and only writes it to a file when asked.
  async part() { return (await this.call('GetProfileParameter', { parameterCategory: 'Output', parameterName: 'Mode' })).parameterValue === 'Advanced' ? 'AdvOut' : 'SimpleOutput'; }
  param(c, n) { return this.call('GetProfileParameter', { parameterCategory: c, parameterName: n }).then(r => r.parameterValue ?? r.defaultParameterValue); }
  setParam(c, n, v) { return this.call('SetProfileParameter', { parameterCategory: c, parameterName: n, parameterValue: String(v) }); }
  async until(fn, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await sleep(100); } return false; }
  async setReplay(on, seconds = this.wish.seconds) {
    if (![15, 30, 60, 120, 300].includes(seconds)) throw new Error('Choose one of the lengths shown.');
    return this.run(on && !this.ready ? 'opening' : 'replay', async () => {
      const active = () => this.raw('GetReplayBufferStatus').then(r => r.outputActive, e => { if (e.code === 604) return null; throw e; });
      if (on) await this.ensureOpen();
      if (this.ready) {
        let now = await active();
        if (now && (!on || seconds !== this.wish.seconds)) { await this.call('StopReplayBuffer'); if (!await this.until(async () => await active() === false, 5000)) throw new Error('OBS is still busy with the last replay. Try again.'); now = false; }
        if (on && !now) {
          const c = await this.part(); await this.setParam(c, 'RecRBTime', seconds); if (await this.param(c, 'RecRB') !== 'true') await this.setParam(c, 'RecRB', true);
          if (now === null) await this.reloadOutputs(); if (await active() === null) throw new Error('OBS needs to be closed and opened once on the computer. Then turn this on again.');
          await this.call('StartReplayBuffer'); if (!await this.until(active, 5000)) throw new Error('OBS didn’t start instant replay. Check OBS on the computer.');
        }
      }
      this.keepWish({ replay: on, seconds });
      this.log('instant replay ' + (on ? `on, ${seconds} s` : 'off')); this.set({ replay: on });
    });
  }
  // OBS only notices that replay was allowed when its settings are loaded again. Changing to an empty profile and straight back does that, without closing OBS.
  async reloadOutputs() {
    const close = new Error('OBS needs to be closed and opened once on the computer. Then turn this on again.');
    const [rec, live, cam] = await Promise.all([this.call('GetRecordStatus'), this.call('GetStreamStatus'), this.raw('GetVirtualCamStatus').catch(() => ({}))]);
    if (rec.outputActive || live.outputActive || cam.outputActive) throw new Error('The first time, this can’t be turned on while OBS is recording or streaming. Stop that first.');
    if (await this.param('Audio', 'SampleRate') !== '48000' || await this.param('Audio', 'ChannelSetup') !== 'Stereo') throw close; // OBS would stop and ask a question on the computer
    const { currentProfileName: mine, profiles } = await this.call('GetProfileList'); if (mine === SPARE) throw close;
    if (profiles.includes(SPARE)) await this.call('RemoveProfile', { profileName: SPARE });
    this.keepWish({ back: mine }); // written down first, so the user's own profile comes back even if this is cut off halfway
    try { await this.call('CreateProfile', { profileName: SPARE }); if (!await this.until(() => this.onProfile(SPARE), 5000)) throw close; } finally { await this.ownProfile(); }
    this.log('OBS loaded its settings again for instant replay');
  }
  // OBS answers before it has really changed profile, so every change is waited for.
  async onProfile(name) { return (await this.call('GetProfileList')).currentProfileName === name; }
  async ownProfile() {
    const mine = this.wish.back; if (!mine) return; let calm = 0;
    const done = await this.until(async () => { if (await this.onProfile(mine)) return ++calm > 3; calm = 0; await this.call('SetCurrentProfile', { profileName: mine }).catch(() => {}); return false; }, 8000);
    if (!done) throw new Error(`OBS is on the wrong profile. In OBS, open Profile and choose ${mine}.`);
    await this.call('RemoveProfile', { profileName: SPARE }).catch(() => {}); this.keepWish({ back: undefined });
  }
  keepWish(more) { this.wish = { ...this.wish, ...more }; try { if (this.wishPath) writeFileSync(this.wishPath, JSON.stringify(this.wish)); } catch (e) { this.log('replay setting: ' + e.message); } }
  async saveReplay() {
    if (!this.ready || !this.s.replay) throw new Error('Turn on instant replay first.');
    let done; const saved = new Promise((ok, no) => { const t = setTimeout(() => { this.off('clip', done); no(new Error('OBS didn’t save the replay. Try again.')); }, 15000); done = f => { clearTimeout(t); ok(f); }; this.once('clip', done); });
    try { await this.call('SaveReplayBuffer'); } catch (e) { done(''); this.off('clip', done); throw e; } const file = await saved; this.log('replay saved'); return { file };
  }
  // Marks become chapters inside the video. If its format can't hold them, they go in a small text file beside it.
  async mark() {
    const r = this.ready && await this.refreshRecord(); if (!r?.outputActive) throw new Error('Marks work while recording.');
    const n = this.s.marks.length + 1; try { await this.raw('CreateRecordChapter', { chapterName: `Mark ${n}` }); } catch { this.beside = true; }
    this.set({ marks: [...this.s.marks, Math.round(r.outputDuration)] });
  }
  note(file) {
    if (!this.beside || !file || !this.s.marks.length) return; this.beside = false; const two = n => String(n).padStart(2, '0');
    try { writeFileSync(file.replace(/\.[^.\\/]+$/, '') + ' marks.txt', this.s.marks.map((ms, i) => { const t = Math.floor(ms / 1000); return `Mark ${i + 1}  ${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}\r\n`; }).join('')); } catch (e) { this.log('marks: ' + e.message); }
  }
  // Counts recorded time, so a pause doesn't use any of it up.
  stopAfter(minutes) {
    if (!minutes) this.limit = null; else if (!(minutes >= 1 && minutes <= 720)) throw new Error('Choose between 1 minute and 12 hours.');
    else this.limit = { minutes, at: this.s.recording ? this.state().ms + minutes * 60e3 : null }; this.set({});
  }
  late() {
    const l = this.limit; if (!l || l.at === null || !this.s.recording || this.s.paused || this.job || Date.now() < (l.again ?? 0) || this.state().ms < l.at) return;
    l.again = Date.now() + 5000; this.log('the chosen recording time is over'); this.stopRecording().catch(e => this.log('stop: ' + e.message));
  }

  // What the phone shows before recording: the picture, the devices and the sound levels.
  watch(n) {
    const was = this.watchers; this.watchers = n;
    if (!this.ready || !was === !n) return;
    this.subscribe(); if (n) { this.eye = { print: null, same: 0 }; this.refreshDevices(true); }
  }
  subscribe() { if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ op: 3, d: { eventSubscriptions: EVENTS | (this.watchers ? METERS : 0) } })); }

  refreshDevices(fresh = false) { // one at a time; asking again meanwhile runs it once more
    if (!this.ready || !this.watchers) return Promise.resolve();
    if (this.reading) { this.again = { fresh: fresh || this.again?.fresh }; return this.reading; }
    return this.reading = this.readDevices(fresh).catch(e => this.log('devices: ' + e.message)).finally(() => {
      this.reading = null; const a = this.again; this.again = null; if (a) return this.refreshDevices(a.fresh);
    });
  }
  async list(input, property, fresh) {
    const old = this.lists[input];
    if (old && !fresh && Date.now() - old.at < 15000) return old.items;
    const r = await this.call('GetInputPropertiesListPropertyItems', { inputName: input, propertyName: property });
    const items = r.propertyItems.filter(x => x.itemEnabled && x.itemValue).map(x => ({ id: x.itemValue, name: x.itemName }));
    this.lists[input] = { at: Date.now(), items }; return items;
  }
  async readDevices(fresh) {
    const [{ inputs }, { sceneItems }] = await Promise.all([this.call('GetInputList'), this.call('GetSceneItemList', { sceneName: this.s.scene })]);
    const item = sceneItems.find(x => x.inputKind === CAMERA && x.sceneItemEnabled); let camera = null;
    if (item) {
      const input = item.sourceName, { inputSettings: v } = await this.call('GetInputSettings', { inputName: input });
      const devices = await this.list(input, 'video_device_id', fresh), device = v.video_device_id ?? '', name = cameraName(device);
      // Plugged into another port, the same camera gets a new id but keeps its name.
      const found = devices.find(x => x.id === device) ?? devices.find(x => x.name === name);
      camera = { input, device, name, found: found?.id ?? '', devices, state: '' };
      if (this.s.camera?.input !== input || this.s.camera.device !== device) this.eye = { print: null, same: 0 };
    }
    const sounds = await Promise.all(inputs.filter(x => SOUND[x.unversionedInputKind]).map(async x => {
      const input = x.inputName, [{ inputSettings: v }, { inputMuted: muted }, devices] = await Promise.all([
        this.call('GetInputSettings', { inputName: input }), this.call('GetInputMute', { inputName: input }), this.list(input, 'device_id', fresh)]);
      const device = v.device_id ?? 'default';
      return { input, kind: SOUND[x.unversionedInputKind], device, devices, muted, found: devices.some(d => d.id === device) };
    }));
    const shown = sceneItems.find(x => x.inputKind === SCREEN && x.sceneItemEnabled); let screen = null;
    if (shown) {
      const input = shown.sourceName, { inputSettings: v } = await this.call('GetInputSettings', { inputName: input });
      const devices = (await this.list(input, 'monitor_id', fresh)).filter(d => d.id !== 'DUMMY').map(d => { const m = /^(.*): (\d+)x(\d+) @/.exec(d.name); return { id: d.id, name: m?.[1] ?? d.name, size: m ? `${m[2]} × ${m[3]}` : '', main: /Primary/.test(d.name) }; });
      const device = v.monitor_id ?? ''; if (this.s.screen?.input !== input || this.s.screen.device !== device) this.black = 0;
      screen = { input, device, devices, found: devices.some(d => d.id === device), state: '' }; screen.state = this.screenState(screen);
    }
    if (camera) camera.state = this.cameraState(camera);
    this.set({ camera, screen, sounds: sounds.sort((a, b) => (a.kind === 'laptop') - (b.kind === 'laptop')) });
  }

  // A live camera never sends exactly the same picture twice, so a repeat means it has frozen.
  cameraState(c) { return !c.found ? 'missing' : this.eye.same < 3 ? '' : this.eye.print ? 'frozen' : 'none'; }
  async print(input) {
    try { return createHash('md5').update((await this.raw('GetSourceScreenshot', { sourceName: input, imageFormat: 'png', imageWidth: 320 })).imageData).digest('hex'); }
    catch { return ''; }
  }
  // A screen that is off or asleep is recorded as plain black. A screen in use always has at least one bright point.
  screenState(s) { return !s.found ? 'missing' : this.black >= 3 ? 'black' : ''; }
  async glow(input) { try { return brightest(Buffer.from((await this.raw('GetSourceScreenshot', { sourceName: input, imageFormat: 'png', imageWidth: 64, imageHeight: 36 })).imageData.split(',')[1], 'base64')); } catch { return 0; } }
  async lookScreen() {
    const s = this.s.screen; if (!s || !this.watchers || !this.ready || this.peering || this.s.fixing) return; this.peering = true;
    try {
      const v = await this.glow(s.input); if (s.input !== this.s.screen?.input || s.device !== this.s.screen.device) return;
      this.black = v > 2 ? 0 : this.black + 1; const state = this.screenState(this.s.screen);
      if (state !== this.s.screen.state) { this.log('screen: ' + (state || 'picture is back')); this.s.screen.state = state; this.set({}); }
      if (state && this.black % 10 === 3) this.refreshDevices(true);
    } finally { this.peering = false; }
  }
  async look() {
    this.lookScreen(); const c = this.s.camera;
    if (!c || !this.watchers || !this.ready || this.looking || this.s.fixing) return;
    this.looking = true;
    try {
      const eye = this.eye, print = await this.print(c.input);
      if (eye !== this.eye || c.input !== this.s.camera?.input) return; // switched meanwhile
      if (print === eye.print) eye.same++; else { eye.print = print; eye.same = 0; }
      const state = this.cameraState(this.s.camera);
      if (state !== this.s.camera.state) { this.log('camera: ' + (state || 'moving again')); this.s.camera.state = state; this.set({}); }
      if (state && eye.same % 5 === 3) this.refreshDevices(true); // has it been unplugged, or come back?
    } finally { this.looking = false; }
  }
  async moving(input, ms) {
    const seen = new Set(), end = Date.now() + ms * this.pace;
    while (Date.now() < end) { const p = await this.print(input); if (p) seen.add(p); if (seen.size >= 3) return true; await sleep(250 * this.pace); }
    return false;
  }

  // How often to ask for a picture. Recording comes first: half as often, and once a second if OBS ever falls behind.
  rate() { return !this.s.recording ? { gap: 33, size: 0 } : this.strained ? { gap: 1000, size: 1 } : { gap: 66, size: 1 }; }
  strain({ renderSkippedFrames: a = 0, outputSkippedFrames: b = 0 }, recording) {
    const n = a + b, more = n - (this.skipped ?? n); this.skipped = n;
    if (!recording) this.strained = false;
    else if (more > 2 && !this.strained && Date.now() - this.shotAt < 3000) { this.strained = true; this.log('OBS skipped frames, so the preview slows down until this recording ends'); }
  }
  saw() { this.shotAt = Date.now(); } // the computer's own screen is being watched, which also takes some of the graphics card
  frame(width = 640, quality = 65, fresh = this.s.recording ? 900 : 120) { // shared by all devices that want the same size
    if (!this.ready) return Promise.reject(new Error('OBS is not open.'));
    const key = `${this.s.scene}/${width}/${quality}`, now = this.shotAt = Date.now(), had = this.shot;
    if (had?.key === key && now - had.at < fresh) return had.p;
    const p = this.raw('GetSourceScreenshot', { sourceName: this.s.scene, imageFormat: 'jpg', imageWidth: width, imageCompressionQuality: quality })
      .then(r => Buffer.from(r.imageData.slice(r.imageData.indexOf(',') + 1), 'base64'));
    const shot = this.shot = { key, at: now, p };
    p.catch(() => { if (this.shot === shot) this.shot = null; });
    return p;
  }
  onLevels(inputs) { // loudest moment since the last update, in dB; null = the device sends nothing at all
    for (const { input } of this.s.sounds) {
      const ch = inputs.find(x => x.inputName === input)?.inputLevelsMul ?? [];
      if (!ch.length) { this.peaks[input] ??= null; continue; }
      const p = Math.max(...ch.map(c => c[1])), db = p > 1e-5 ? Math.round(200 * Math.log10(p)) / 10 : -100;
      this.peaks[input] = Math.max(this.peaks[input] ?? -100, db);
    }
    if (++this.meterTurn % 2) return;
    this.emit('levels', this.peaks); this.peaks = {};
  }

  // Separate from run(): recording can still be stopped while a camera restarts.
  async fix(label, fn) {
    if (!this.ready) throw new Error('OBS is not open.');
    if (this.s.fixing) throw new Error('Still changing the last device.');
    this.set({ fixing: label });
    try { return await fn(); } finally { this.eye = { print: null, same: 0 }; await this.refreshDevices(); this.set({ fixing: '' }); }
  }
  apply(input, settings) { return this.call('SetInputSettings', { inputName: input, inputSettings: settings, overlay: true }); }
  setDevice(input, id) {
    const c = this.s.camera?.input === input ? this.s.camera : null, d = c ?? this.s.sounds.find(x => x.input === input), to = d?.devices.find(x => x.id === id);
    if (!to) return Promise.reject(new Error('That device isn’t connected any more.'));
    return this.fix(c ? 'camera' : 'sound', async () => {
      if (!c) { await this.apply(input, { device_id: id }); this.log(`${input}: now ${to.name}`); return; }
      const { inputSettings: v } = await this.call('GetInputSettings', { inputName: input });
      const now = Object.fromEntries(FORMAT.filter(k => k in v).map(k => [k, v[k]]));
      // Each camera keeps its own size and format, so coming back to one never lowers its quality.
      if (v.video_device_id && v.video_device_id !== id) { this.formats[v.video_device_id] = now; this.saveFormats(); }
      const want = this.formats[id] ?? now;
      await this.apply(input, { ...want, video_device_id: id });
      if (!await this.moving(input, 5000)) {
        if (want.res_type) await this.apply(input, { res_type: 0 }); // may not offer that size: let it choose
        if (!want.res_type || !await this.moving(input, 5000)) { if (want.res_type) await this.apply(input, want); throw new Error(`${to.name} isn’t sending a moving picture.`); }
      }
      this.log(`${input}: now ${to.name}`);
    });
  }
  // The other screen may be a different size, so it is fitted into the space the old one filled.
  setScreen(id) {
    const s = this.s.screen, to = s?.devices.find(x => x.id === id); if (!to) return Promise.reject(new Error('That screen isn’t connected any more.'));
    return this.fix('screen', async () => {
      const [{ sceneItems }, { baseWidth, baseHeight }] = await Promise.all([this.call('GetSceneItemList', { sceneName: this.s.scene }), this.call('GetVideoSettings')]);
      const item = sceneItems.find(x => x.sourceName === s.input), t = item?.sceneItemTransform;
      if (t && t.boundsType === 'OBS_BOUNDS_NONE') {
        const whole = !t.width || (!t.positionX && !t.positionY && t.scaleX === 1 && t.scaleY === 1);
        await this.call('SetSceneItemTransform', { sceneName: this.s.scene, sceneItemId: item.sceneItemId, sceneItemTransform: { boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: whole ? baseWidth : t.width, boundsHeight: whole ? baseHeight : t.height } });
      }
      await this.apply(s.input, { monitor_id: id, method: 0 }); this.black = 0; // automatic: the older method can't see a screen on the other graphics card
      for (let i = 0; i < 12; i++) { await sleep(250 * this.pace); if (await this.glow(s.input) > 2) break; }
      this.log(`${s.input}: now ${to.name}`);
    });
  }
  saveFormats() { try { if (this.formatsPath) writeFileSync(this.formatsPath, JSON.stringify(this.formats)); } catch (e) { this.log('formats: ' + e.message); } }
  restartCamera() {
    return this.fix('restart', async () => {
      await this.refreshDevices(true); const c = this.s.camera;
      if (!c) throw new Error('This scene has no camera.');
      if (!c.found) throw new Error(`${c.name || 'The camera'} isn’t connected. Plug it back in, then try again.`);
      await this.apply(c.input, { video_device_id: c.found }); // the same settings again make OBS reopen the camera
      if (await this.moving(c.input, 5000)) return this.log('camera restarted');
      const other = c.devices.find(x => x.id !== c.found && /usb#/i.test(x.id)); // what works by hand: another camera and back
      if (other) {
        try { await this.apply(c.input, { video_device_id: other.id }); await sleep(1500 * this.pace); } finally { await this.apply(c.input, { video_device_id: c.found }); }
        if (await this.moving(c.input, 6000)) return this.log('camera restarted by way of ' + other.name);
      }
      throw new Error('The camera is still frozen. Unplug it, plug it back in, then try again.');
    });
  }
  async unmute(input) {
    if (!this.s.sounds.some(x => x.input === input)) throw new Error('That sound source no longer exists.');
    await this.call('SetInputMute', { inputName: input, inputMuted: false }); await this.refreshDevices();
  }
}
