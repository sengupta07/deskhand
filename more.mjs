// What the phone can ask for besides recording. Everything marked `pin` also needs the user's own PIN.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';
import { Routines } from './routines.mjs';
const KEYS = { enter: [13], tab: [9], esc: [27], back: [8], del: [0x2E], left: [0x25], up: [0x26], right: [0x27], down: [0x28], pgup: [0x21], pgdn: [0x22], home: [0x24], end: [0x23], space: [0x20], start: [0x5B],
  copy: [0x11, 0x43], cut: [0x11, 0x58], paste: [0x11, 0x56], undo: [0x11, 0x5A], all: [0x11, 0x41], switch: [0x12, 9], close: [0x12, 0x73], desktop: [0x5B, 0x44], f5: [0x74], black: [0x42], full: [0x7A] };
const PLAYERS = [[/spotify/i, 'Spotify'], [/brave/i, 'Brave'], [/chrome/i, 'Chrome'], [/edge/i, 'Edge'], [/firefox|^308046B0AF4A39CB/i, 'Firefox'], [/vlc/i, 'VLC'], [/zune/i, 'Media Player'], [/opera/i, 'Opera'], [/netflix/i, 'Netflix'], [/whatsapp/i, 'WhatsApp']];
export const player = id => PLAYERS.find(([r]) => r.test(id))?.[1] ?? (id.split('!').pop().split(/[\\/]/).pop().replace(/\.exe$/i, '').split('_')[0].split('.').pop() || 'Laptop');
export const webAddress = s => { s = String(s ?? '').trim(); if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'https://' + s; let u; try { u = new URL(s); } catch { } if (!u || !/^https?:$/.test(u.protocol) || !/\.|^localhost$/.test(u.hostname) || u.username || u.password) throw new Error('That isn’t a web address.'); return u; };
const num = (v, most) => Math.max(-most, Math.min(most, Math.round(Number(v) || 0)));

export function more({ obs, laptop, power, lock, share, later, favourites, routines, away, changed = () => {}, log = () => {} }) {
  let favs = []; try { favs = JSON.parse(readFileSync(favourites, 'utf8')); } catch { }
  const keep = () => { writeFileSync(favourites + '.tmp', JSON.stringify(favs)); renameSync(favourites + '.tmp', favourites); };
  let apps = null, appsAt = 0; const icons = new Map();
  const start = async () => { if (!apps || Date.now() - appsAt > 10 * 60e3) { const l = await laptop.call('start', {}, 20000); // web links, help files and uninstallers only get in the way
      apps = l.filter(a => a.name && !/^uninstall|uninstall(er)?$|^read ?me|\b(documentation|manuals?|release notes|faqs?|website)\b/i.test(a.name)).sort((a, b) => a.name.localeCompare(b.name)); appsAt = Date.now(); } return apps; };
  const known = async id => { const a = (await start()).find(x => x.id === id); if (!a) throw new Error('That app isn’t on the computer any more.'); return a; };
  const ok = async p => { await p; return { ok: true }; };
  const unit = v => Math.max(0, Math.min(1, Number(v) || 0)), paths = new Map();
  const wins = async () => { const r = await laptop.call('windows'); return { screens: r.screens, windows: r.windows.map(({ path, ...w }) => { const icon = path ? createHash('sha1').update(path).digest('hex').slice(0, 16) : ''; if (icon) paths.set(icon, path); return { ...w, icon }; }) }; };
  const scene = n => { const s = obs.state().scenes ?? []; if (!s.includes(n)) throw new Error('OBS has no scene with that name.'); };
  const round = routines && new Routines({ file: routines, changed, log, steps: {
    app: { check: async s => { const a = await known(s.id); return { id: a.id, name: a.name }; }, say: s => `Open ${s.name}`, run: async s => laptop.call('launch', { app: (await known(s.id)).id }) },
    web: { check: s => { const u = webAddress(s.url); return { url: u.href, name: u.hostname.replace(/^www\./, '') }; }, say: s => `Open ${s.name}`, run: s => laptop.call('web', { url: webAddress(s.url).href }) },
    scene: { check: s => ({ name: String(s.name ?? '').slice(0, 100) }), say: s => `Scene ${s.name}`, run: async s => { await obs.open(); scene(s.name); await obs.setScene(s.name); } },
    record: { say: () => 'Start recording', run: () => obs.startRecording() },
    stop: { say: () => 'Stop recording', run: () => obs.stopRecording() },
    replay: { say: () => 'Turn on instant replay', run: () => obs.setReplay(true) },
    volume: { check: s => ({ level: Math.max(0, num(s.level, 100)) }), say: s => `Volume ${s.level}%`, run: s => laptop.call('volume', { level: s.level }) },
    output: { check: s => ({ id: String(s.id), name: String(s.name ?? '').slice(0, 80) }), say: s => `Sound on ${s.name}`, run: s => laptop.call('output', { device: s.id }) },
    dark: { say: () => 'Dark screens', run: () => laptop.call('dark', { on: true }) },
    lock: { say: () => 'Lock the computer', run: () => laptop.call('lock') },
    wait: { check: s => ({ seconds: Math.max(1, num(s.seconds, 60)) }), say: s => `Wait ${s.seconds} seconds` } } });
  return {
    round, // for the snapshot: what is running now
    'GET /api/mixer': { run: () => laptop.call('mixer') },
    'POST /api/mix': { run: b => ok(laptop.call('mix', { key: String(b.key), ...(typeof b.muted === 'boolean' ? { muted: b.muted } : { level: Math.max(0, num(b.level, 100)) }) })) },
    'GET /api/lights': { run: () => laptop.call('lights', {}, 15000) },
    'POST /api/light': { run: b => ok(laptop.call('light', { key: String(b.key), level: Math.max(0, num(b.level, 100)) }, 15000)) },

    'POST /api/close-obs': { state: true, run: () => obs.close(path => laptop.call('quit', { path }, 20000)) },
    'POST /api/replay': { state: true, run: b => obs.setReplay(b.on === true, b.seconds === undefined ? undefined : Number(b.seconds)) },
    'POST /api/replay/save': { run: () => obs.saveReplay() },
    'POST /api/mark': { state: true, run: () => obs.mark() },
    'POST /api/stop-after': { state: true, run: b => obs.stopAfter(Number(b.minutes) || 0) },

    'GET /api/screens': { pin: true, run: () => laptop.call('screens') },
    'GET /api/screenshot': { pin: true, stream: async (req, res, q) => {
      if (laptop.locked) throw new Error('The computer is locked, so there is nothing to see.'); const b = Buffer.from(await laptop.call('picture', { screen: Math.max(0, num(q.get('screen'), 15)) }, 20000), 'base64'), t = new Date(), d = [t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes(), t.getSeconds()].map(n => String(n).padStart(2, '0'));
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': b.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin', 'content-disposition': `attachment; filename="Screenshot ${d.slice(0, 3).join('-')} ${d.slice(3).join('.')}.png"` }); res.end(b); } },
    'POST /api/point': { pin: true, run: b => ok(laptop.call('point', { screen: Math.max(0, num(b.screen, 15)), x: unit(b.x), y: unit(b.y), ...(['left', 'right'].includes(b.button) && { button: b.button, how: ['down', 'up'].includes(b.how) ? b.how : 'click' }) })) },
    'GET /api/windows': { pin: true, run: wins },
    'GET /api/window-icon': { raw: async (res, q) => { const id = 'w' + q.get('id'), path = paths.get(q.get('id')); if (!path) throw new Error('No icon.'); let i = icons.get(id); if (i === undefined) { i = await laptop.call('fileicon', { path, size: 64 }); icons.set(id, i); } if (!i) throw new Error('No icon.'); return [Buffer.from(i, 'base64'), 'image/png', 'max-age=86400']; } },
    'POST /api/front': { pin: true, run: b => ok(laptop.call('front', { key: String(b.key) })) },
    'POST /api/move': { pin: true, run: b => laptop.call('move', { key: String(b.key) }) },

    'GET /api/routines': { pin: true, run: () => round.list() },
    'POST /api/routines': { pin: true, max: 20000, run: b => b.remove ? round.remove(b.remove) : round.save(b) },
    'POST /api/routine': { pin: true, run: b => round.run(b.key) },

    'GET /api/media': { run: async () => { const [s, now] = await Promise.all([laptop.call('sound'), laptop.call('media').catch(() => null)]); return { ...s, now: now && { ...now, app: player(now.app) } }; } },
    'GET /api/art': { raw: async res => { const a = await laptop.call('art'); if (!a) throw new Error('No picture.'); const b = Buffer.from(a, 'base64'); return [b, b[0] === 0x89 ? 'image/png' : 'image/jpeg']; } },
    'POST /api/volume': { run: b => ok(typeof b.muted === 'boolean' ? laptop.call('mute', { on: b.muted }) : laptop.call('volume', { level: Math.max(0, num(b.level, 100)) })) },
    'POST /api/output': { run: b => ok(laptop.call('output', { device: String(b.id) })) },
    'POST /api/play': { run: b => ok(laptop.call('play', { what: ['next', 'previous'].includes(b.what) ? b.what : 'toggle' })) },

    'GET /api/status': { run: () => laptop.call('status') },
    'GET /api/apps': { run: () => laptop.call('apps') },
    'POST /api/close': { pin: true, run: b => { if (/obs64\.exe$/i.test(b.key) && b.force !== true) return obs.close(path => laptop.call('quit', { path }, 20000)).then(() => ({ closed: true, name: 'OBS Studio' })); if (/obs64\.exe$/i.test(b.key) && obs.state().recording) throw new Error('OBS is recording. Stop that first.'); return laptop.call('close', { key: String(b.key), force: b.force === true }, 15000); } },
    ...(away && { 'POST /api/away-off': { pin: true, state: true, run: () => away.turn(false) } }),
    'POST /api/lock': { run: () => ok(laptop.call('lock')) },
    'POST /api/dark': { run: b => ok(laptop.call('dark', { on: b.on === true })) },
    'POST /api/off': { state: true, run: () => power.turnOff() },
    'POST /api/restart': { state: true, run: () => power.go('restart') },
    'POST /api/sleep': { state: true, run: () => power.go('sleep') },
    'POST /api/later': { state: true, run: b => later.start({ minutes: Number(b.minutes), downloads: b.downloads === true }) },
    'POST /api/later/cancel': { state: true, run: () => later.cancel() },

    'POST /api/pin': { state: true, run: (b, phone) => lock.choose(phone.id, String(b.pin)) },
    'POST /api/unlock': { state: true, run: (b, phone) => lock.unlock(phone.id, String(b.pin)) },
    'POST /api/relock': { state: true, run: (b, phone) => lock.close(phone.id) },

    'POST /api/mouse': { pin: true, run: b => ok(laptop.call('mouse', { x: num(b.x, 4000), y: num(b.y, 4000), wheel: num(b.wheel, 4000), side: num(b.side, 4000), ...(['left', 'right'].includes(b.button) && { button: b.button, how: ['down', 'up'].includes(b.how) ? b.how : 'click' }) })) },
    'POST /api/keys': { pin: true, run: b => { const k = Object.hasOwn(KEYS, b.key) && KEYS[b.key]; if (!k) throw new Error('Unknown key.'); return ok(laptop.call('keys', { keys: k })); } },
    'POST /api/type': { pin: true, max: 20000, run: b => ok(laptop.call('type', { text: String(b.text ?? '').slice(0, 4000) })) },

    'GET /api/start': { pin: true, run: start },
    'GET /api/icon': { raw: async (res, q) => { const id = q.get('id'); let i = icons.get(id); if (i === undefined) { await known(id); i = await laptop.call('icon', { app: id, size: 128 }); icons.set(id, i); } if (!i) throw new Error('No icon.'); return [Buffer.from(i, 'base64'), 'image/png', 'max-age=86400']; } },
    'GET /api/favourites': { pin: true, run: () => favs },
    'POST /api/favourites': { pin: true, run: async b => {
      if (b.remove) favs = favs.filter(f => f.key !== b.remove);
      else { if (favs.length >= 40) throw new Error('That’s a lot of buttons. Remove one first.');
        const f = b.url ? (u => ({ url: u.href, name: String(b.name || u.hostname.replace(/^www\./, '')).slice(0, 40) }))(webAddress(b.url)) : (a => ({ app: a.id, name: a.name }))(await known(b.app));
        if (!favs.some(x => (x.app ?? x.url) === (f.app ?? f.url))) favs.push({ key: randomBytes(6).toString('hex'), ...f }); }
      keep(); return favs; } },
    'POST /api/open-it': { pin: true, run: async b => { const f = favs.find(x => x.key === b.key); if (!f) throw new Error('That button was removed.'); return ok(f.url ? laptop.call('web', { url: f.url }) : laptop.call('launch', { app: (await known(f.app)).id })); } },
    'POST /api/web': { pin: true, max: 8000, run: b => ok(laptop.call('web', { url: webAddress(b.url).href })) },

    'POST /api/clip': { pin: true, max: 400000, run: b => ok(laptop.call('copy', { text: String(b.text ?? '').slice(0, 100000) })) },
    'GET /api/clip': { pin: true, run: () => laptop.call('copied') },
    'GET /api/files': { pin: true, run: (b, phone, q) => share.list(q.get('in')) },
    'GET /api/file': { pin: true, stream: (req, res, q) => share.send(q.get('id'), req, res) },
    'POST /api/file': { pin: true, stream: async (req, res, q) => ({ name: await share.receive(q.get('name') ?? '', req) }) },
  };
}
