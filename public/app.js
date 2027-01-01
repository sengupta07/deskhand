const $ = id => document.getElementById(id), body = document.body;
let st = null, got = 0, seen = 0, es = null, view = 'loading', failedShown = false, holding = 0, tab = 'record', picking = false;
const at = { record: 'main', control: 'pad', share: 'text', laptop: 'status' }; // the part showing inside each tab
const here = where => (tab + '/' + (at[tab] ?? '')).startsWith(where);
const nap = ms => new Promise(r => setTimeout(r, ms));
const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
const time = ms => { const s = Math.floor(ms / 1000), p = n => String(n).padStart(2, '0'), h = Math.floor(s / 3600); return (h ? h + ':' + p(Math.floor(s / 60) % 60) : Math.floor(s / 60)) + ':' + p(s % 60); };
const post = (u, b) => fetch(u, { method: 'POST', headers: { 'x-obs-remote': '1', 'content-type': 'application/json' }, body: JSON.stringify(b ?? {}) });
const svg = (d, c = '') => `<svg class="${c}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  camera: '<rect class="f" x="2" y="6.2" width="13.6" height="11.6" rx="3"/><path class="f" d="M17 10.6l3.6-2.7c.6-.4 1.4 0 1.4.7v6.8c0 .7-.8 1.1-1.4.7L17 13.4z"/>',
  mic: '<rect class="f" x="8.7" y="2.6" width="6.6" height="11.6" rx="3.3"/><path d="M5.7 11.2a6.3 6.3 0 0 0 12.6 0M12 17.6V21M9 21h6"/>',
  laptop: '<path class="f" d="M3.6 9.3h2.9l4.3-3.7c.5-.4 1.2-.1 1.2.6v11.6c0 .7-.7 1-1.2.6l-4.3-3.7H3.6c-.6 0-1-.4-1-1v-3.4c0-.6.4-1 1-1z"/><path d="M15.2 9.3a4 4 0 0 1 0 5.4M17.9 6.8a7.5 7.5 0 0 1 0 10.4"/>',
  updown: '<path d="M5 8.5 12 2l7 6.5M5 15.5 12 22l7-6.5"/>', check: '<path d="M4 12.8 9.6 18.5 20 6"/>',
  wifi: '<path d="M2.5 9.2a14 14 0 0 1 19 0M6 13a9 9 0 0 1 12 0M9.4 16.6a4 4 0 0 1 5.2 0M12 20v.1M4 3l16 18"/>',
  off: '<path d="M12 3.5v8M7.1 6.6a7.5 7.5 0 1 0 9.8 0"/>', warn: '<circle cx="12" cy="12" r="9.5"/><path d="M12 7v6M12 16.6v.1"/>',
  spin: '', screen: '<rect x="2.5" y="4" width="19" height="12.5" rx="2.5"/><path d="M8.5 20.5h7M12 16.5v4"/>',
  note: '<path d="M9 17.5V5.2l10-2v12.3"/><ellipse class="f" cx="6.6" cy="17.7" rx="3" ry="2.5"/><ellipse class="f" cx="16.6" cy="15.7" rx="3" ry="2.5"/>',
  play: '<path class="f" d="M7 4.6v14.8c0 .9 1 1.4 1.7.9l11-7.4c.7-.4.7-1.4 0-1.8l-11-7.4C8 3.2 7 3.700 7 4.600z"/>', pause: '<rect class="f" x="6" y="4" width="4.400" height="16" rx="1.400"/><rect class="f" x="13.600" y="4" width="4.400" height="16" rx="1.400"/>',
  mute: '<path class="f" d="M3.6 9.3h2.9l4.3-3.700c.5-.4 1.200-.1 1.200.6v11.600c0 .7-.7 1-1.200.6l-4.300-3.700H3.600c-.6 0-1-.4-1-1v-3.400c0-.6.4-1 1-1z"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>',
  go: '<path d="M8 3l9 9-9 9"/>', plus: '<path d="M12 4v16M4 12h16"/>', minus: '<path d="M5 12h14"/>', x: '<path d="M5 5l14 14M19 5 5 19"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5.500 5 12.500 0 18M12 3c-5 5.500-5 12.500 0 18"/>',
  folder: '<path class="f" d="M2.500 7c0-1.400 1-2.500 2.400-2.500h4.300c.7 0 1.300.3 1.700.8l1 1.200h7.200c1.400 0 2.400 1 2.400 2.400v8.200c0 1.400-1 2.400-2.400 2.400H4.900c-1.400 0-2.400-1-2.400-2.400z"/>', file: '<path d="M6 2.800h7.500L19 8.300V19a2.200 2.200 0 0 1-2.200 2.200H6.700A2.200 2.200 0 0 1 4.500 19V5A2.200 2.200 0 0 1 6.700 2.800M13 3v6h6"/>',
  photo: '<rect x="3" y="4.500" width="18" height="15" rx="3"/><circle class="f" cx="8.500" cy="9.800" r="1.700"/><path d="M3.500 17l5-4 3.500 2.800 4-4.300 4.500 4.500"/>', film: '<rect x="3" y="4.500" width="18" height="15" rx="3"/><path class="f" d="M10 8.800v6.400l5.300-3.200z"/>',
  lock: '<rect class="f" x="5" y="10.500" width="14" height="10" rx="2.600"/><path d="M8 10.500V7.600a4 4 0 0 1 8 0v2.900"/>', moon: '<path class="f" d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z"/>', dark: '<rect x="2.500" y="4" width="19" height="12.500" rx="2.500"/><path d="M8.500 20.500h7M4 3l16 18"/>',
  restart: '<path d="M19.5 12a7.500 7.500 0 1 1-2.200-5.300L19.500 9M19.500 4v5h-5"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5.300l3.300 2"/>', back: '<path d="M9 5.500h9.500A2.500 2.500 0 0 1 21 8v8a2.500 2.500 0 0 1-2.500 2.500H9L3 12zM12 9.500l5 5M17 9.500l-5 5"/>', left: '<path d="M16 3l-9 9 9 9"/>',
  battery: '<rect x="2" y="7" width="17" height="10" rx="3"/><path d="M22 10.500v3"/><rect class="f" x="4.300" y="9.300" width="9" height="5.400" rx="1.400"/>', chip: '<rect x="6" y="6" width="12" height="12" rx="2.500"/><path d="M9.500 2.500V6M14.500 2.500V6M9.500 18v3.500M14.500 18v3.500M2.500 9.500H6M2.500 14.500H6M18 9.500h3.500M18 14.500h3.500"/>', cube: '<path d="M12 2.800 20 7.300v9.400l-8 4.500-8-4.500V7.300zM4.300 7.500 12 12l7.700-4.500M12 12v9"/>',
  memory: '<rect x="2.500" y="6.500" width="19" height="9" rx="2"/><path d="M7 10v2M12 10v2M17 10v2M6 15.500v3M10 15.500v3M14 15.500v3M18 15.500v3"/>', disk: '<rect x="3" y="4" width="18" height="16" rx="3.500"/><path d="M3 13.500h18M7 16.900h.1M10 16.900h.1"/>', ok: '<circle class="f" cx="12" cy="12" r="10"/><path d="M7.500 12.500l3 3 6-6.500" stroke="#1C1C1E" stroke-width="2.200"/>',
  shot: '<path d="M8 3.500H6A2.500 2.500 0 0 0 3.500 6v2M16 3.500h2A2.500 2.500 0 0 1 20.500 6v2M8 20.500H6A2.500 2.500 0 0 1 3.500 18v-2M16 20.500h2a2.500 2.500 0 0 0 2.500-2.500v-2"/><circle cx="12" cy="12" r="3.500"/>', big: '<path d="M14 3.500h6.500V10M10 20.500H3.500V14M20 4l-6.500 6.500M4 20l6.500-6.500"/>', small: '<path d="M20 10h-6V4M4 14h6v6M14 10l6.500-6.500M10 14l-6.500 6.500"/>', flag: '<path class="f" d="M6 3.500h11.500c.9 0 1.300 1 .7 1.700L15.500 8.500l2.700 3.300c.6.700.2 1.700-.7 1.700H7.500V20.500a1 1 0 0 1-2 0V4.500a1 1 0 0 1 .5-1z"/>', replay: '<path d="M4.500 12a7.500 7.500 0 1 0 2.200-5.300L4.500 9M4.500 4v5h5"/><path class="f" d="M10.500 9v6l4.600-3z"/>',
  sun: '<circle class="f" cx="12" cy="12" r="4.200"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>', sliders: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.600"/><circle cx="8" cy="17" r="2.600"/>', move: '<path d="M3.500 8h15M14.500 4l4 4-4 4M20.500 16h-15M9.500 12l-4 4 4 4"/>', bolt: '<path class="f" d="M13.500 2.500 5 13.500h5.500L9.500 21.500 19 10h-6z"/>', dots: '<path d="M5.500 12h.1M12 12h.1M18.500 12h.1" stroke-width="3.600"/>', pcs: '<rect x="2.500" y="4" width="13" height="9.500" rx="2"/><path d="M6 17.500h6M9 13.500v4"/><rect class="f" x="17.500" y="8" width="4.500" height="11" rx="1.400"/>', stop: '<rect class="f" x="5" y="5" width="14" height="14" rx="3"/>', record: '<circle class="f" cx="12" cy="12" r="7.500"/>',
  keyboard: '<rect x="2" y="5.500" width="20" height="13" rx="3"/><path d="M6 9.500h.1M10 9.500h.1M14 9.500h.1M18 9.500h.1M8 14.500h8"/>' };
const make = (tag, cls = '', html = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (tag === 'button') e.type = 'button'; if (html) e.innerHTML = html; return e; };
const line = (cls, t, tag = 'span') => { const e = make(tag, cls); e.textContent = t; return e; };
// Ask the computer for something. Problems come back as plain sentences.
async function api(u, b) {
  let r, j; try { r = await (b === undefined ? fetch(u, { cache: 'no-store', signal: AbortSignal.timeout(20000) }) : post(u, b)); j = await r.json(); } catch { throw new Error('The computer didn’t get that. Check the Wi-Fi and try again.'); }
  if (r.status === 401) { showPair(); throw new Error('This device is not paired any more.'); }
  if (r.status === 423 && st?.anywhere?.far) { trying = 0; begin(); throw Object.assign(new Error(j.error), { locked: true }); }
  if (r.status === 423) { if (st?.pin) st.pin.open = false; draw(); throw Object.assign(new Error(j.error), { locked: true }); }
  if (!r.ok) throw new Error(j.error); return j;
}
const SPIN = `<svg class="spin" viewBox="0 0 24 24" aria-hidden="true">${Array.from({ length: 8 }, (_, i) => `<line x1="12" y1="3" x2="12" y2="7" stroke-width="2.4" transform="rotate(${i * 45} 12 12)" style="animation-delay:${(i / 10 - .8).toFixed(1)}s"/>`).join('')}</svg>`;
const LABEL = { screen: 'Screen', camera: 'Camera', mic: 'Microphone', laptop: 'Computer sound' };
const short = n => n.replace(/^(?:Microphone|Headset|Headphones|Speakers?)(?: Array)? \((?:\d+- )?(.+)\)$/, '$1'); // "Microphone (USB Audio Device)" doesn't fit

// A spring that starts where things are and keeps the finger's speed. No overshoot.
const still = matchMedia('(prefers-reduced-motion: reduce)');
function spring(from, to, v, set, done, response = .36) {
  if (still.matches) { set(to); done?.(); return () => {}; }
  const w = 2 * Math.PI / response, a = from - to, b = v + w * a, t0 = performance.now(); let id, on = true;
  const end = setTimeout(() => stop(true), response * 2200); // also when the screen isn't being drawn
  const stop = fin => { if (!on) return; on = false; clearTimeout(end); cancelAnimationFrame(id); if (fin) { set(to); done?.(); } };
  const step = () => { const t = (performance.now() - t0) / 1000, x = (a + b * t) * Math.exp(-w * t); if (Math.abs(x) < .4 && t > .1) return stop(true); set(to + x); id = requestAnimationFrame(step); };
  step(); return () => stop(false);
}
// Follows one finger and knows how fast it was going when it let go (px per second).
function speed() { const h = []; return { add: p => { h.push([performance.now(), p]); if (h.length > 6) h.shift(); }, get: () => { const n = performance.now(), r = h.filter(x => n - x[0] < 100); if (r.length < 2) return 0; const [a, b] = [r[0], r.at(-1)]; return b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) * 1000 : 0; } }; }

/* ---------- picture ---------- */
let looking = false, pictured = 0;
let feeding = null, deskWant; // whose pictures are arriving: OBS's or a screen's. extras.js says when a screen is wanted
let wire = null, wiredAt = 0, asked = 'false', coming = null, painting = false; // the open line to the computer: see live.mjs
const wired = () => wire?.readyState === 1, tell = o => { if (wired()) wire.send(JSON.stringify(o)); };
function connect() {
  if (wire || document.hidden || Date.now() - wiredAt < 2000) return; wiredAt = Date.now();
  const w = wire = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live`); w.binaryType = 'arraybuffer'; asked = 'false'; feeding = null;
  w.onopen = () => see(); w.onclose = w.onerror = () => { if (wire === w) { wire = null; coming = null; } };
  w.onmessage = e => {
    if (wire !== w) return; if (typeof e.data !== 'string') return paint(e.data); const m = JSON.parse(e.data);
    if ('now' in m) { feeding = m.now; coming = null; } if (m.same) pictured = Date.now(); if (m.nothing && typeof feeding === 'number') pictured = 0; if (m.locked) { if (st?.pin) st.pin.open = false; released?.(); draw(); } if (m.error) fail(m.error);
  };
}
const hang = () => { const w = wire; wire = null; coming = null; w?.close(); };
function see() {
  const on = !document.hidden && !$('remote').hidden && !['loading', 'lost', 'off'].includes(view), want = !on ? false : here('record/picture') && body.classList.contains('live') ? true : deskWant?.() ?? false, sig = JSON.stringify(want);
  if (wired() && sig !== asked) { asked = sig; feeding = null; coming = null; pictured = 0; tell({ see: want }); }
}
async function paint(d) { // always the newest: one that arrives while another is being drawn replaces any still waiting
  if (coming) tell({ got: 1 }); coming = [d, feeding]; if (painting) return; painting = true;
  while (coming) { const [d, from] = coming; coming = null; try { const i = await createImageBitmap(new Blob([d], { type: 'image/jpeg' })); if (from === feeding && from !== null) show1(i, from === 'obs' ? $('pic') : $('deskPic')); else i.close(); } catch {} tell({ got: 1 }); }
  painting = false;
}
function show1(b, pic = $('pic')) { if (pic.width !== b.width || pic.height !== b.height) { pic.width = b.width; pic.height = b.height; } pic.getContext('2d').drawImage(b, 0, 0); b.close(); pictured = Date.now(); fitted?.(); }
let fitted;
async function look() { // without the open line: asks for the next picture only after the last arrived, so a slow Wi-Fi just means fewer
  see(); if (looking || wired()) return; looking = true;
  while (here('record/picture') && body.classList.contains('live') && !document.hidden && !$('remote').hidden && !wired()) {
    try {
      const r = await fetch('/api/frame', { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (!r.ok) throw 0;
      show1(await createImageBitmap(await r.blob()));
    } catch { await nap(800); }
    await nap(st?.recording ? 900 : 130);
  }
  looking = false;
}
function veil(el, v) { // [icon, title, detail, button, action, what it sends]
  const sig = JSON.stringify(v ?? 0); if (el.dataset.sig === sig) return;
  el.dataset.sig = sig; el.hidden = !v; el.parentNode.classList.toggle('veiled', !!v); if (!v) return;
  const [icon, title, detail, button, url, data] = v, p = (c, t) => { const e = document.createElement('p'); e.className = c; e.textContent = t; return e; };
  el.innerHTML = icon === 'spin' ? SPIN : svg(ICON[icon]); el.append(p('headline', title)); if (detail) el.append(p('sub', detail));
  if (button) { const b = document.createElement('button'); b.type = 'button'; b.className = 'pill headline press'; b.textContent = button; b.onclick = () => act(url, data); el.append(b); }
}

/* ---------- devices ---------- */
const heard = {}; // per source: last loud moment, and since when it sends nothing
const devices = () => [...(st?.screen ? [{ ...st.screen, kind: 'screen' }] : []), ...(st?.camera ? [{ ...st.camera, kind: 'camera' }] : []), ...(st?.sounds ?? [])];
const current = x => x.devices.find(d => d.id === (x.kind === 'camera' ? x.found : x.device));
const nameOf = (x, d) => x.kind === 'camera' ? (d.name ?? '').replace(/ \(Windows Virtual Camera\)$/, '') : short(d.name ?? '');
const label = x => devices().filter(y => y.kind === x.kind).length > 1 ? x.input : LABEL[x.kind];
const sizeOf = d => [d?.size, d?.main && 'main screen'].filter(Boolean).join(', ') || 'Live';
function condition(x) { // what it is doing right now, and whether that is a problem
  if (x.kind === 'screen') return st.fixing === 'screen' ? ['Switching'] : st.locked && x.state !== 'missing' ? ['Black while the computer is locked', 1] : { black: ['Black, it may be off', 1], missing: ['Not connected', 1], '': [sizeOf(current(x))] }[x.state];
  if (x.kind === 'camera') return st.fixing === 'restart' ? ['Restarting'] : st.fixing === 'camera' ? ['Switching'] : { frozen: ['Frozen', 1], none: ['No picture', 1], missing: ['Not connected', 1], '': ['Live'] }[x.state];
  const h = heard[x.input] ?? {}, now = Date.now(), mic = x.kind === 'mic';
  return !x.found ? [`${mic ? 'Your voice' : 'Computer sound'} won’t be recorded`, 1] : x.muted ? ['Muted', 1] : now - h.loud < 1500 ? ['Picking up sound'] : h.dead && now - h.dead > 2500 ? ['No signal', mic] : [mic ? 'Quiet, try talking' : 'Nothing playing'];
}
const visual = x => x.kind === 'screen' || x.kind === 'camera', pictures = () => devices().filter(visual), sounds = () => devices().filter(x => !visual(x));
function rows(box, all) {
  const sig = JSON.stringify(all.map(x => [x.input, x.kind]));
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.replaceChildren(...all.map(x => {
      const e = document.createElement('div'); e.className = 'row';
      e.innerHTML = `<button class="open" type="button" aria-haspopup="dialog"><span class="tile">${svg(ICON[x.kind])}</span><span class="what"><span class="body cut" style="display:block"></span><span class="foot cut" style="display:block"></span></span>${visual(x) ? '' : `<span class="level">${'<i></i>'.repeat(10)}</span>`}${svg(ICON.updown, 'updown')}</button>${visual(x) ? '' : '<button class="small press" type="button" hidden>Unmute</button>'}`;
      e.querySelector('.open').onclick = () => deviceSheet(x.input);
      const u = e.querySelector('.small'); if (u) u.onclick = () => act('/api/unmute', { input: x.input });
      return e;
    }));
  }
  all.forEach((x, i) => {
    const e = box.children[i], [how, bad] = condition(x), d = current(x), name = d ? nameOf(x, d) : nameOf(x, x) || 'Not connected';
    text(e.querySelector('.body'), name); text(e.querySelector('.foot'), how); e.querySelector('.foot').classList.toggle('bad', !!bad);
    const tile = 'tile ' + x.kind + (bad && !st.fixing ? ' dim' : ''); if (e.firstChild.firstChild.className !== tile) e.firstChild.firstChild.className = tile;
    const aria = `${label(x)}: ${name}. ${how}`; if (e.firstChild.ariaLabel !== aria) e.firstChild.ariaLabel = aria;
    if (!visual(x)) { e.querySelector('.level').hidden = !x.found || x.muted; e.querySelector('.updown').style.display = x.muted ? 'none' : ''; e.querySelector('.small').hidden = !x.muted || !x.found; }
  });
}
function levels(l) {
  const now = Date.now(); seen = now;
  sounds().forEach((x, i) => {
    const db = l[x.input] ?? null, h = heard[x.input] ??= {};
    if (db === null) h.dead ||= now; else h.dead = 0;
    if (db !== null && db > -50) h.loud = now;
    const n = db === null ? 0 : Math.round((db + 60) / 6);
    $('sndList').children[i]?.querySelectorAll('.level i').forEach((b, k) => b.classList.toggle('on', k < n));
  });
}

/* ---------- sheet: follows the finger, can be caught mid-way ---------- */
const sheet = $('sheet'); let shown = null, y = 0, halt = () => {};
const tall = () => sheet.offsetHeight + 30;
const place = v => { y = v; sheet.style.transform = `translateY(${v}px)`; sheet.style.setProperty('--dim', Math.max(0, Math.min(1, 1 - v / tall()))); };
// `fill` draws what is inside. It runs again when things change, for sheets that say so.
function openSheet(name, fill, live) { halt(); shown = live ? fill : null; text($('sheetName'), name); $('picks').dataset.sig = ''; $('picks').replaceChildren(); fill($('picks')); if (!sheet.open) { sheet.showModal(); place(tall()); } halt = spring(y, 0, 0, place, null, .4); }
function closeSheet(v = 0) { halt(); halt = spring(y, tall(), v, place, () => { if (sheet.open) sheet.close(); }); }
sheet.addEventListener('close', () => { shown = null; $('picks').replaceChildren(); });
sheet.addEventListener('cancel', e => { e.preventDefault(); closeSheet(); });
sheet.addEventListener('click', e => { if (e.target === sheet && e.clientY < sheet.getBoundingClientRect().top) closeSheet(); });
$('done').onclick = () => closeSheet();
let grab = null;
sheet.addEventListener('pointerdown', e => { if (e.isPrimary && !e.target.closest('.scroll,.field,input')) grab = { at: e.clientY, y, v: speed(), on: false }; });
sheet.addEventListener('pointermove', e => {
  if (!grab) return; grab.v.add(e.clientY);
  if (!grab.on) { if (Math.abs(e.clientY - grab.at) < 8) return; halt(); grab.on = true; grab.at = e.clientY; grab.y = y; sheet.setPointerCapture(e.pointerId); }
  const d = grab.y + e.clientY - grab.at; place(d < 0 ? d * 60 * .55 / (60 + .55 * -d) : d); // gives a little upwards, like rubber
});
const drop = () => { const g = grab; grab = null; if (!g?.on) return; const v = g.v.get(); if (y + v * .15 > tall() * .4) closeSheet(v); else { halt(); halt = spring(y, 0, v, place); } };
sheet.addEventListener('pointerup', drop); sheet.addEventListener('pointercancel', drop);
const choice = (t, on, fn, small, c = '') => { const b = make('button', 'body ' + c), s = line('', t); if (small) s.append(line('', small, 'small')); b.append(s); if (on !== null) { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', on); } if (on) b.insertAdjacentHTML('beforeend', svg(ICON.check)); b.onclick = fn; return b; };
const group = (...kids) => { const g = make('div', 'picks'); g.append(...kids); return g; };
function deviceSheet(input) {
  const first = devices().find(d => d.input === input); if (!first) return;
  openSheet(label(first), box => {
    const x = devices().find(d => d.input === input); if (!x) return closeSheet();
    const now = current(x)?.id, sig = JSON.stringify([x.devices, now, x.found]); if (box.dataset.sig === sig) return; box.dataset.sig = sig;
    const g = group(...x.devices.map(d => choice(nameOf(x, d), d.id === now, () => { closeSheet(); if (d.id === now) return; heard[x.input] = {}; if (x.kind === 'screen') act('/api/screen', { id: d.id }); else act('/api/device', { input: x.input, id: d.id }); }, x.kind === 'screen' ? sizeOf(d) : '')));
    g.setAttribute('role', 'radiogroup'); g.setAttribute('aria-labelledby', 'sheetName'); box.replaceChildren(g);
    if (x.kind === 'camera' && x.found) box.append(group(choice('Restart camera', null, () => { closeSheet(); act('/api/restart-camera'); }, '', 'act')));
  }, true);
}

/* ---------- scenes ---------- */
function scenes(names) {
  const box = $('scenes'), sig = JSON.stringify(names); $('seg').hidden = names.length < 2;
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig; for (const l of box.querySelectorAll('label')) l.remove();
    box.append(...names.map(n => { const l = document.createElement('label'), i = document.createElement('input'); i.type = 'radio'; i.name = 'scene'; i.value = n; i.onchange = () => { mark(box); act('/api/scene', { name: n }); }; l.append(i, n); return l; })); box.dataset.at = '';
  }
  for (const i of box.querySelectorAll('input')) if (i.checked !== (i.value === st.scene)) { i.checked = i.value === st.scene; if (i.checked) i.parentNode.scrollIntoView({ inline: 'center', block: 'nearest' }); }
  mark(box);
}
function mark(box) {
  const l = box.querySelector('label:has(:checked)'); if (!l?.offsetWidth) return;
  const at = l.offsetLeft + ',' + l.offsetWidth; if (box.dataset.at === at) return;
  const i = box.firstChild; if (!box.dataset.at) { i.style.transition = 'none'; requestAnimationFrame(() => i.style.transition = ''); }
  box.dataset.at = at; box.style.setProperty('--x', l.offsetLeft + 'px'); box.style.setProperty('--w', l.offsetWidth + 'px');
}

/* ---------- tabs and their parts: always opens on the record button, and the camera's picture is only fetched in Picture ---------- */
const TABS = ['record', 'media', 'control', 'share', 'laptop'];
function show(t, part) {
  const same = t === tab; tab = body.dataset.tab = t; if (part) at[t] = part;
  for (const n of TABS) { $('tab-' + n).setAttribute('aria-selected', n === t); $(n).hidden = n !== t; }
  for (const p of $(t).querySelectorAll('.part')) p.hidden = p.id !== at[t];
  for (const i of $(t).querySelectorAll('.parts input')) i.checked = i.value === at[t];
  pictured = 0; $('pic').getContext('2d').clearRect(0, 0, 9999, 9999); if (sheet.open) { halt(); sheet.close(); } if (!same || part) scrollTo(0, 0);
  for (const b of document.querySelectorAll('.seg>div')) { if (!same) b.dataset.at = ''; mark(b); } entered?.(); draw();
}
let entered; // tabs.js fills this in: what to load when a tab or part opens
for (const n of TABS) $('tab-' + n).onclick = () => show(n, n === 'record' ? 'main' : undefined);
for (const i of document.querySelectorAll('.parts input')) i.onchange = () => show(tab, i.value);

/* ---------- the whole screen from one state ---------- */
const GONE = { off: ['Turning off', 'This takes a moment', 'Computer is off', 'The computer is off', 'To start it, press its power button, under the lid on a laptop.'], restart: ['Restarting', 'This takes a minute or two', 'Restarting', 'The computer is restarting', 'Sign in on the computer, and this reconnects by itself.'], sleep: ['Going to sleep', 'Your open apps are kept', 'Computer is asleep', 'The computer is asleep', 'To wake it, press a key on its keyboard.'] };
function draw() {
  const quiet = Date.now() - seen > 9000, lost = st && quiet, c = st?.camera, scr = st?.screen, gone = GONE[st?.power];
  const s = !st ? 'loading' : gone ? 'off' : lost ? 'lost' : st.busy === 'stopping' ? 'stopping' : st.recording ? 'recording' : /opening|starting/.test(st.busy) ? 'starting' : st.obs === 'open' ? 'ready' : 'closed';
  const ms = st ? st.ms + (st.recording && !st.paused && !lost ? Date.now() - got : 0) : 0, here2 = !['loading', 'lost', 'off'].includes(s);
  view = s; if (body.dataset.s !== s) body.dataset.s = s;
  const live = st?.obs === 'open' && here2;
  const blind = live && scr && st.locked, seeing = !live || st.fixing ? '' : blind ? 'Computer locked: the screen records black' : { black: 'The screen being recorded is black', missing: 'The screen isn’t connected' }[scr?.state] ?? { frozen: 'The camera is frozen', none: 'No picture from the camera', missing: 'The camera isn’t connected' }[c?.state] ?? '';
  const hearing = live && !st.fixing && st.sounds?.some(x => x.kind === 'mic' && x.muted) ? 'The microphone is muted' : '', trouble = seeing || hearing;
  const to = st?.laptop ? `Connected to ${st.laptop}` : 'Computer connected', bare = st?.installed === false;
  const low = st?.freeGB != null && st.freeGB < 10 ? `Only ${st.freeGB} GB left on the computer` : '', plan = planned?.() ?? '', deep = tab === 'record' && at.record !== 'main';
  const main = {
    loading: ['Connecting', 'Looking for your computer'], lost: ['No connection', 'Trying again'],
    off: gone && (quiet ? [gone[2], 'Done from this device'] : [gone[0], st.recording ? 'Saving the recording first' : gone[1]]),
    closed: bare ? ['No OBS', 'Recording needs OBS Studio'] : ['Ready', low || plan || to], ready: ['Ready', trouble || low || plan || (st?.lastFile ? `Saved ${st.lastFile}` : to)],
    starting: [st?.busy === 'opening' ? 'Opening OBS' : 'Starting', 'This takes a few seconds'],
    recording: [st?.paused ? 'Paused' : 'Recording', trouble || low || (st?.paused ? 'Paused in OBS' : st?.scene ?? '')], stopping: ['Saving', 'Finishing the recording'] }[s];
  const [title, sub] = !here2 || (tab === 'record' && !deep) ? main : deep ? [{ picture: 'Picture', sound: 'Sound', extras: 'Extras' }[at.record], { recording: 'Recording', stopping: 'Saving the recording', closed: 'OBS is closed', starting: 'Opening OBS' }[s] ?? { picture: 'What OBS will record', sound: 'What OBS will hear', extras: 'Replay, timer and marks' }[at.record]] : heading();
  text($('title'), title); text($('sub'), sub); body.classList.toggle('rec', s === 'recording' && tab === 'record');
  $('dotPic').hidden = !seeing || here('record/picture'); $('dotSnd').hidden = !hearing || here('record/sound'); $('dotRec').hidden = s !== 'recording' || tab === 'record';
  text($('timer'), time(s === 'recording' || s === 'stopping' ? ms : 0));
  text($('do'), s === 'recording' ? st.stop?.left != null ? `Hold to stop. Stops by itself in ${time(Math.max(0, st.stop.left - (st.paused ? 0 : Date.now() - got)))}` : 'Hold to stop' : s === 'ready' || s === 'closed' ? 'Record' : '');
  $('key').setAttribute('aria-label', s === 'recording' ? 'Hold to stop' : 'Record'); $('key').disabled = !['ready', 'closed', 'recording'].includes(s) || (s === 'closed' && bare);
  if (!here2 && $('bye').open) closeBye();
  if (st?.power === 'failed' && !failedShown) fail('The computer refused to do that.'); failedShown = st?.power === 'failed';

  const away = { loading: ['spin', 'Connecting', 'This device and the computer need to be on the same Wi-Fi.'],
    lost: ['wifi', 'Can’t find the computer', st?.recording ? 'It was recording when the connection dropped, and may still be.' : 'Check that it’s awake and on the same Wi-Fi.'],
    off: gone && (quiet ? [st.power === 'sleep' ? 'moon' : st.power, gone[3], gone[4]] : ['spin', gone[0]]) }[s];
  veil($('note'), away); $('away').hidden = here2;
  const shut = here2 && ['control', 'share'].includes(tab) && !st.pin?.open; gate?.(shut);
  for (const n of TABS) { const h = n !== tab || !here2 || shut; if ($(n).hidden !== h) { $(n).hidden = h; if (!h) { for (const b of $(n).querySelectorAll('.seg>div')) { b.dataset.at = ''; mark(b); } entered?.(); } } }
  if (body.classList.contains('live') !== live) { body.classList.toggle('live', live); pictured = 0; if (live) $('pic').getContext('2d').clearRect(0, 0, 9999, 9999); else if (sheet.open && shown) closeSheet(); }
  $('picList').hidden = $('sndList').hidden = !live; if (live) { rows($('picList'), pictures()); rows($('sndList'), sounds()); if (shown) shown($('picks')); scenes(st.scenes ?? []); if (here('record/picture')) look(); } else $('seg').hidden = true;
  $('again').hidden = !live || !c?.found || !!st.fixing || !!c.state;
  const restart = ['Restart camera', '/api/restart-camera'], other = scr?.devices.find(d => d.id !== scr.device), swap = other ? [`Show ${other.name}`, '/api/screen', { id: other.id }] : [];
  const closed = s === 'closed' ? bare ? [] : ['Open OBS', '/api/open'] : null;
  veil($('veil'), live ? st.fixing === 'restart' ? ['spin', 'Restarting the camera'] : st.fixing === 'camera' ? ['spin', 'Switching camera'] : st.fixing === 'screen' ? ['spin', 'Switching screen']
      : blind ? ['lock', 'The computer is locked', 'OBS only sees a black screen until someone signs in on the computer.'] : scr?.state === 'black' ? ['dark', 'This screen is black', 'It may be switched off or asleep.', ...swap] : scr?.state === 'missing' ? ['dark', 'That screen isn’t connected', '', ...swap]
      : c?.state === 'frozen' ? ['warn', 'The camera is frozen', '', ...restart] : c?.state === 'none' ? ['warn', 'No picture from the camera', '', ...restart]
      : c?.state === 'missing' ? ['warn', `${nameOf({ kind: 'camera' }, c) || 'The camera'} isn’t connected`, 'Plug it in, or choose another camera.'] : Date.now() - pictured > 3000 ? ['spin', 'Waiting for the picture'] : null
    : closed ? ['camera', bare ? 'OBS isn’t installed' : 'OBS is closed', bare ? 'Install OBS Studio on the computer, then run Set up again.' : 'Open it to see the picture.', ...closed] : ['spin', 'Opening OBS on the computer']);
  $('sndOff').hidden = live; veil($('sndVeil'), live ? null : closed ? ['mic', bare ? 'OBS isn’t installed' : 'OBS is closed', bare ? 'Install OBS Studio on the computer, then run Set up again.' : 'Open it to check the sound.', ...closed] : ['spin', 'Opening OBS on the computer']);
  extra?.(); extra2?.();
}
let planned, heading, gate, extra, extra2; // from tabs.js
function take(x) { if (x.shut) return showFront(x); st = x; got = seen = Date.now(); draw(); }
let errT;
function fail(m, good) { const e = $('err'); text($('errText'), m); e.classList.toggle('good', !!good); $('errIcon').innerHTML = svg(good ? ICON.ok : WARN); e.classList.remove('out'); e.hidden = false; clearTimeout(errT); errT = setTimeout(unfail, good ? 2500 : 12000); }
const WARN = '<path class="f" d="M10.3 4.2 2.6 17.6A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-2.9L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9v4.6M12 16.9v.1" stroke="#1C1C1E" stroke-width="2.2"/>';
function unfail() { const e = $('err'); if (e.hidden) return; clearTimeout(errT); e.classList.add('out'); errT = setTimeout(() => { e.hidden = true; }, 350); }
$('err').onclick = unfail;
async function act(u, b) {
  unfail();
  try { const r = await post(u, b), j = await r.json(); if (r.status === 401) return showPair(); if (!r.ok) fail(j.error); else take(j); }
  catch { fail('The computer didn’t get that. Check the Wi-Fi and try again.'); }
  draw();
}
$('again').onclick = () => act('/api/restart-camera');

/* ---------- record: tap starts, a short hold stops, so a pocket can't end a recording ---------- */
const key = $('key'), HOLD = 700; let from = 0, raf, downView = '';
const ring = v => { if (holding !== v) { holding = v; key.style.setProperty('--hold', v); key.classList.toggle('held', v > 0); draw(); } };
function tick() { if (!from) return; const k = Math.min(1, (performance.now() - from) / HOLD); ring(Math.max(k, .001)); if (k === 1) { from = 0; navigator.vibrate?.(40); ring(0); act('/api/stop'); } else raf = requestAnimationFrame(tick); }
const cancel = () => { from = 0; ring(0); };
function down() { downView = view; if (view === 'recording' && !from) { from = performance.now(); tick(); } }
key.addEventListener('pointerdown', down); for (const e of ['pointerup', 'pointercancel', 'pointerleave', 'blur']) key.addEventListener(e, cancel);
key.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) down(); if (view === 'recording') e.preventDefault(); }); key.addEventListener('keyup', cancel);
key.addEventListener('contextmenu', e => e.preventDefault());
key.addEventListener('click', e => {
  const start = view === 'ready' || view === 'closed';
  if (start && downView !== 'recording') { navigator.vibrate?.(20); act('/api/start'); }
  else if (view === 'recording' && e.detail === 0 && !downView) act('/api/stop'); // screen readers can't hold
  downView = '';
});

/* ---------- turn off, restart, sleep: open, then slide. Two steps, so it can't happen by accident ---------- */
const bye = $('bye'), slide = $('slide'), thumb = $('thumb'); let x0 = null, moved = 0, sv, rest = () => {}, byeT;
const far = () => slide.clientWidth - thumb.offsetWidth - 8;
const put = x => { moved = Math.max(0, Math.min(far(), x)); slide.style.setProperty('--x', moved + 'px'); slide.style.setProperty('--p', moved / far()); };
function closeBye() { clearTimeout(byeT); bye.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, fill: 'forwards' }); byeT = setTimeout(() => { bye.close(); bye.getAnimations().forEach(a => a.cancel()); }, 220); }
const BYE = { off: ['slide to turn off', 'Turn off now', 'Your open apps come back next time. To start the computer, press its power button, under the lid on a laptop.'], restart: ['slide to restart', 'Restart now', 'Open apps are closed. If one has unsaved work, the computer waits and asks. You sign in on the computer afterwards.'], sleep: ['slide to sleep', 'Sleep now', 'Your open apps stay open. This remote can’t wake it, so press a key on its keyboard.'] }; let byeKind = 'off';
function openBye(kind) { byeKind = kind; const [a, b, why] = BYE[kind]; text($('slideText'), a); thumb.setAttribute('aria-label', b); thumb.innerHTML = svg(ICON[kind === 'sleep' ? 'moon' : kind]); slide.dataset.k = kind; text($('why'), (st?.recording ? 'The recording is saved first. ' : '') + (kind === 'off' && st?.keeps === false ? 'Open apps are closed, so save your work first. To start the computer, press its power button.' : why));
  clearTimeout(byeT); bye.getAnimations().forEach(a => a.cancel()); if (!bye.open) bye.showModal(); bye.animate([{ opacity: 0 }, { opacity: 1 }], 250); x0 = null; rest(); put(0); }
const turnOff = () => { closeBye(); navigator.vibrate?.(80); act('/api/' + byeKind); };
$('keep').onclick = closeBye; bye.addEventListener('cancel', e => { e.preventDefault(); closeBye(); });
thumb.addEventListener('pointerdown', e => { rest(); x0 = e.clientX - moved; sv = speed(); sv.add(e.clientX); try { thumb.setPointerCapture(e.pointerId); } catch {} });
thumb.addEventListener('pointermove', e => { if (x0 === null) return; sv.add(e.clientX); put(e.clientX - x0); });
thumb.addEventListener('pointerup', () => { if (x0 === null) return; x0 = null; const v = sv.get(), f = far(); if (moved > f * .9 || (moved > f * .6 && moved + v * .15 > f)) { put(f); turnOff(); } else rest = spring(moved, 0, v, put); });
thumb.addEventListener('pointercancel', () => { x0 = null; rest = spring(moved, 0, 0, put); });
thumb.addEventListener('contextmenu', e => e.preventDefault());
thumb.addEventListener('click', e => { if (e.detail === 0) turnOff(); }); // keyboards and screen readers can't slide

/* ---------- connection and pairing ---------- */
function listen() { es?.close(); es = new EventSource('/api/events'); es.onmessage = e => take(JSON.parse(e.data)); es.addEventListener('levels', e => levels(JSON.parse(e.data))); }
let trying = 0, fresh = false, choosing = false; // one connection attempt at a time; the timers below repeat it. Nothing on screen goes away before the next thing is there
async function begin() {
  if (Date.now() - trying < 3000) return;
  trying = Date.now();
  try {
    const r = await fetch('/api/state', { cache: 'no-store', signal: AbortSignal.timeout(2900) });
    if (r.status === 401) return showPair();
    const j = await r.json(); if (j.shut) { showFront(j); return 'shut'; } if (choosing) return 'open';
    if (fresh && j.anywhere?.on && !j.pin?.set) { fresh = false; return firstPin(j); } // it would stay closed away from home without one
    fresh = false; $('pair').hidden = $('front').hidden = true; $('frontGate').replaceChildren(); $('frontGate').dataset.for = ''; $('remote').hidden = false; take(j); listen(); connect(); return 'open';
  } catch {}
}
const cells = () => { const v = $('pin').value; $('boxes').querySelectorAll('b').forEach((b, i) => { text(b, v[i] ?? ''); b.className = i === Math.min(v.length, 5) ? 'at' : ''; }); };
// Opened from outside the home: nothing is shown, not even whether it is recording, before the PIN.
function showFront(j) {
  es?.close(); hang(); stats = null; choosing = false; $('remote').hidden = $('pair').hidden = true; $('front').hidden = false; body.dataset.s = 'ready'; st = { ...j, anywhere: { far: true } };
  const box = $('frontGate'), want = j.pin.set ? 'pin' : 'none'; if (box.dataset.for === want) return; box.dataset.for = want;
  if (j.pin.set) return pinPad(box, () => { trying = 0; begin(); });
  const say = make('div', 'say'), sub = line('sub', 'Away from home, this only opens with your PIN. On your home Wi-Fi it opens by itself.', 'p'), b = line('pill headline', 'Try again', 'button'); b.type = 'button';
  b.onclick = async () => { b.disabled = true; text(b, 'Checking'); const r = await refresh(); b.disabled = false; text(b, 'Try again'); if (r !== 'open') text(sub, r === 'shut' ? 'You still seem to be away. Turn on Wi-Fi on this phone, wait a few seconds, and try again.' : 'Can’t reach the computer. Check that Wi-Fi and Tailscale are on.'); };
  say.append(line('headline', 'Choose a PIN at home first', 'h2'), sub); box.replaceChildren(say, b);
}
function firstPin(j) {
  choosing = true; st = j; $('remote').hidden = $('pair').hidden = true; $('front').hidden = false; const box = $('frontGate'), go = () => { choosing = false; trying = 0; begin(); }; box.dataset.for = 'first';
  pinPad(box, go); text(box.querySelector('.sub'), 'You need it to open this away from home. It also protects typing, files and closing apps.'); const later = line('later', 'Later', 'button'); later.type = 'button'; later.onclick = go; box.append(later); return 'open';
}
setInterval(() => { if (!$('front').hidden && !document.hidden && !choosing) begin(); }, 1000); // back home: no PIN needed after all
const refresh = () => { trying = 0; return begin(); };
// Pull down to refresh. The page follows the finger, and a full pull asks the computer for everything again.
{ const el = make('div', 'pull', SPIN + '<p class="sub"></p>'), NEED = 72; el.setAttribute('role', 'status'); body.append(el); let y0 = null, x0 = 0, d = 0, busy = false;
  const put = v => { d = v; el.style.setProperty('--d', v + 'px'); body.style.setProperty('--pulled', v + 'px'); el.style.setProperty('--o', Math.min(1, v / NEED)); el.classList.toggle('ready', v >= NEED); };
  const rest = () => { el.classList.remove('on', 'held'); put(0); };
  addEventListener('touchstart', e => { y0 = null; if (busy || e.touches.length !== 1 || scrollY > 0 || document.querySelector('dialog[open]') || e.target.closest('.pad,.desk,.clicks,.shutter,.slide,.got,input,textarea,select')) return; y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; }, { passive: true });
  addEventListener('touchmove', e => { if (y0 === null) return; const dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0; if (e.touches.length > 1 || scrollY > 0 || (!d && (dy < -8 || Math.abs(dx) > Math.max(10, dy)))) { y0 = null; return rest(); } if (dy < 12) return put(0); text(el.lastChild, ''); el.classList.add('on', 'held'); const was = d; put(150 * (1 - Math.exp(-(dy - 12) / 170))); if (was < NEED && d >= NEED) buzz(8); }, { passive: true });
  addEventListener('touchcancel', () => { y0 = null; if (!busy) rest(); });
  addEventListener('touchend', async () => { if (y0 === null) return; y0 = null; if (d < NEED) return rest(); busy = true; el.classList.remove('held'); el.classList.add('going'); put(NEED); const [r] = await Promise.all([refresh(), nap(450)]); if (r === 'open' && !$('remote').hidden) entered?.(); el.classList.remove('going'); if (!r) { text(el.lastChild, 'Can’t reach the computer'); await nap(1600); } busy = false; rest(); }); }
function showPair() { es?.close(); hang(); $('remote').hidden = true; $('pair').hidden = false; body.dataset.s = 'ready'; cells(); }
let pairing = false;
async function pair(pin) {
  if (pairing) return; pairing = true; text($('perr'), '');
  try {
    const m = /Android[^;)]*; ([^;)]+)/.exec(navigator.userAgent)?.[1];
    const r = await post('/api/pair', { pin, name: m && m !== 'K' ? m : /Android/.test(navigator.userAgent) ? 'Android phone' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /Macintosh/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows computer' : /CrOS/.test(navigator.userAgent) ? 'Chromebook' : /Linux/.test(navigator.userAgent) ? 'Linux computer' : 'Browser' });
    if (r.ok) { trying = 0; fresh = true; return await begin(); }
    text($('perr'), (await r.json()).error); $('pin').value = ''; cells();
  } catch { text($('perr'), 'Can’t reach the computer. Check that both are on the same Wi-Fi.'); } finally { pairing = false; }
}
$('pin').oninput = e => { e.target.value = e.target.value.replace(/\D/g, ''); cells(); if (e.target.value.length === 6) pair(e.target.value); };
$('form').onsubmit = e => { e.preventDefault(); pair($('pin').value); };
document.addEventListener('visibilitychange', () => { if (!$('front').hidden) { if (!document.hidden && !choosing) refresh(); return; } if ($('remote').hidden) return; if (document.hidden) { es?.close(); released?.(); hang(); if (tab === 'record') show('record', 'main'); } else { trying = 0; begin(); } }); // nothing is sent to a phone in a pocket
const remark = () => { for (const b of document.querySelectorAll('.seg>div')) { b.dataset.at = ''; mark(b); } }; let released;
addEventListener('resize', remark); document.fonts?.ready.then(remark);
setInterval(() => { if (!$('remote').hidden) { draw(); if (st) connect(); see(); if (!document.hidden && (!st || es?.readyState === 2 || Date.now() - seen > 9000)) begin(); } }, 250);
async function open() {
  const pin = /^#(\d{6})$/.exec(location.hash)?.[1]; show('record', 'main');
  if (pin) {
    if (location.protocol === 'http:') // The computer's name keeps working if its number changes, so prefer it when this device can find it.
    try {
      const { host } = await (await fetch('/api/ping')).json();
      const better = `http://${host}.local:${location.port}`;
      if (host && location.origin !== better) { await fetch(better + '/api/ping', { signal: AbortSignal.timeout(2500) }); return location.replace(`${better}/#${pin}`); }
    } catch {}
    history.replaceState(null, '', '/'); showPair(); $('pin').value = pin; cells(); return pair(pin);
  }
  begin();
}
