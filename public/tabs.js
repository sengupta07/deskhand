// Media, Control, Share and Laptop. app.js holds the shared pieces and the Record tab.
const ask = async (u, b, good) => { unfail(); try { const r = await api(u, b); if (good) fail(good, true); return r; } catch (e) { if (!e.locked) fail(e.message); } }; // undefined = it didn't work
const buzz = ms => navigator.vibrate?.(ms);
const gb = n => n >= 1e12 ? (n / 1e12).toFixed(1) + ' TB' : n >= 1e10 ? Math.round(n / 1e9) + ' GB' : n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : n ? Math.max(1, Math.round(n / 1e3)) + ' KB' : 'Empty';
const mins = ms => { const m = Math.ceil(ms / 60e3), h = Math.floor(m / 60); return ms <= 60e3 ? `${Math.max(1, Math.ceil(ms / 1000))} s` : h ? `${h} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`; };
// Sends the newest value only, one at a time, so a slider never builds up a queue.
function newest(send) { let busy = false, next, has = false; return async v => { next = v; has = true; if (busy) return; busy = true; while (has) { has = false; await send(next); } busy = false; }; }
// One row of a list: icon tile, two lines of text, and something at the end.
function row(icon, colour, name, small, end, fn) {
  const r = make('div', 'row'), o = make(fn ? 'button' : 'div', fn ? 'open' : 'stat'); if (icon) o.append(icon instanceof Node ? icon : make('span', 'tile ' + colour, svg(ICON[icon])));
  const w = make('span', 'what'), a = line('body cut', name), b = line('foot cut', small ?? ''); a.style.display = b.style.display = 'block'; b.hidden = !small; w.append(a, b); o.append(w); if (end) o.append(end); if (fn) o.onclick = fn; r.append(o); return r;
}
const arrow = () => { const s = make('span', '', svg(ICON.go, 'go')); return s.firstChild; };

/* ---------- headings ---------- */
const planLeft = () => { const l = st?.later; return !l ? '' : l.left !== null ? `Turning off in ${mins(Math.max(0, l.left - (Date.now() - got)))}` : 'Turning off after downloads'; };
planned = planLeft;
heading = () => tab === 'media' ? ['Media', sound ? outName(sound.outputs.find(o => o.id === sound.output)) : 'Sound on the computer']
  : tab === 'control' ? ['Control', !st.pin?.open ? 'Locked' : st.locked ? 'Sign in on the computer first' : st.routine ? `${st.routine.name}: ${st.routine.what}` : { pad: 'Mouse and keyboard', desk: 'Your computer’s screen', slides: 'For presentations', open: 'Routines, windows and apps' }[at.control]]
  : tab === 'share' ? ['Share', !st.pin?.open ? 'Locked' : 'Between this device and the computer']
  : ['Computer', planLeft() || (stats ? (stats.battery === null ? 'Plugged in' : stats.plugged ? stats.charging ? `Charging, ${stats.battery}%` : 'Plugged in' : `On battery, ${stats.battery}%`) : 'How it is doing')];

/* ---------- loading: only what is on screen, and only while it is ---------- */
const LOAD = { media: [1200, loadMedia], 'laptop/status': [2000, loadStats], 'laptop/apps': [2500, loadApps] }; // extras.js adds its own
let due = 0, loading = false;
async function load() {
  const k = Object.keys(LOAD).find(here); if (!k || loading || document.hidden || Date.now() < due || ['loading', 'lost', 'off'].includes(view)) return; loading = true;
  try { await LOAD[k][1](); if (silent) { silent = false; } } catch (e) { if (!silent && !e.locked) { silent = true; fail(e.message); } } finally { loading = false; due = Date.now() + LOAD[k][0]; }
}
let entered2, silent = false; // a problem that keeps happening is shown once
setInterval(load, 200);
entered = () => { due = 0; if (here('control/open') && st?.pin?.open) loadGrid(); entered2?.(); if (here('share/files') && st?.pin?.open && !trail.length) browse(); if (!here('control/pad') && !here('control/desk')) stopTyping(); };

/* ---------- PIN ---------- */
function pinPad(box, done) {
  let val = '', first = '', busy = false; const chosen = !!st.pin.set, say = make('div', 'say'), head = line('headline', '', 'h2'), sub = line('sub', '', 'p'), dots = make('div', 'dots', '<i></i><i></i><i></i><i></i>'), nums = make('div', 'nums');
  const words = (h, s) => { text(head, h); text(sub, s); }, start = () => chosen ? words('Enter your PIN', 'Forgot it? On the computer, open Deskhand from the Start menu and remove the phone.') : words('Choose a PIN', 'It protects typing, files and closing apps, even if someone picks up this device.');
  const fill = () => dots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < val.length));
  const wrong = (h, s) => { buzz([30, 40, 30]); words(h, s); val = ''; fill(); dots.classList.remove('shake'); void dots.offsetWidth; dots.classList.add('shake'); };
  async function put(n) {
    if (busy) return; if (n === 'back') { val = val.slice(0, -1); return fill(); } if (val.length === 4) return; val += n; fill(); buzz(8); if (val.length < 4) return; busy = true; await nap(140);
    if (!chosen && !first) { first = val; val = ''; fill(); words('Type it once more', 'So it’s the PIN you meant.'); }
    else if (!chosen && first !== val) { first = ''; wrong('Those didn’t match', 'Choose a PIN again.'); }
    else try { take(await api(chosen ? '/api/unlock' : '/api/pin', { pin: val })); done(); } catch (e) { wrong(e.message, chosen ? 'Forgot it? On the computer, open Deskhand from the Start menu and remove the phone.' : 'Choose a PIN again.'); first = ''; }
    busy = false;
  }
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, '', 0, 'back']) { const b = make(n === '' ? 'span' : 'button', n === 'back' ? 'bare' : ''); if (n === 'back') { b.innerHTML = svg(ICON.back); b.setAttribute('aria-label', 'Delete'); } else if (n !== '') text(b, String(n)); if (n !== '') b.onclick = () => put(n); nums.append(b); }
  start(); say.append(head, sub, dots); box.replaceChildren(say, nums);
}
let gated = '';
gate = shut => { const want = shut ? 'pin' + st.pin?.set : ''; $('gate').hidden = !shut; $('relock').hidden = !st?.pin?.open || !['control', 'share'].includes(tab) || ['loading', 'lost', 'off'].includes(view); if (gated === want) return; gated = want; if (shut) { stopTyping(); trail = []; $('got').hidden = $('keepIt').hidden = true; text($('got'), ''); $('browse').replaceChildren(); pinPad($('gate'), () => {}); } else $('gate').replaceChildren(); };
$('relock').onclick = () => act('/api/relock');
document.addEventListener('keydown', e => { const g = [$('gate'), $('frontGate')].find(x => x.offsetParent && x.querySelector('.nums')); if (g && /^(\d|Backspace)$/.test(e.key)) { const b = g.querySelectorAll('.nums button'); b[e.key === 'Backspace' ? 10 : e.key === '0' ? 9 : e.key - 1]?.click(); } });

/* ---------- media ---------- */
let sound = null, holdLevel = 0, cover = null;
const outName = o => { const m = /^(?:\d+ - )?(.*?) ?\((.*)\)$/.exec(o?.name ?? ''); if (!m) return o?.name || 'No speaker connected'; return /^(speakers?|headphones?|headset|earphones?)$/i.test(m[1].replace(/^\d+- /, '')) ? m[2].replace(/^\d+- /, '') : m[1]; };
const setLevel = v => { $('level').style.setProperty('--v', v + '%'); text($('levelText'), v + '%'); };
async function loadMedia() {
  sound = await api('/api/media'); const n = sound.now; $('media').classList.toggle('paused', !n?.playing);
  text($('song'), n ? n.title || `Playing in ${n.app}` : 'Nothing is playing'); text($('artist'), n ? [n.artist, n.title && n.app].filter(Boolean).join(', ') || 'On the computer' : 'Start something on the computer');
  const want = n?.playing ? 'pause' : 'play'; if ($('toggle').dataset.i !== want) { $('toggle').dataset.i = want; $('toggle').innerHTML = svg(ICON[want]); $('toggle').setAttribute('aria-label', want === 'play' ? 'Play' : 'Pause'); }
  $('prev').disabled = !n?.previous; $('next').disabled = !n?.next; $('run').style.visibility = n?.length > 0 ? '' : 'hidden'; if (n?.length > 0) $('run').firstChild.style.width = Math.min(100, n.at / n.length * 100) + '%';
  const art = n?.art ? n.title + n.artist : ''; if (art !== cover) { cover = art; const c = $('cover'); c.classList.remove('on'); if (art) { c.onload = () => c.classList.add('on'); c.onerror = () => { cover = null; }; c.src = '/api/art?t=' + Date.now(); } }
  if (Date.now() > holdLevel) { $('level').value = sound.level; setLevel(sound.level); } $('vol').classList.toggle('off', sound.muted); $('level').disabled = !sound.outputs.length;
  const m = $('mute'); m.classList.toggle('on', sound.muted); m.setAttribute('aria-pressed', sound.muted); if (m.dataset.i !== String(sound.muted)) { m.dataset.i = sound.muted; m.innerHTML = svg(ICON[sound.muted ? 'mute' : 'laptop']); }
  const o = sound.outputs.find(x => x.id === sound.output), sig = JSON.stringify([o, sound.outputs.length]), l = $('outList'); if (l.dataset.sig !== sig) { l.dataset.sig = sig; l.replaceChildren(row('laptop', 'pink', outName(o), 'Where the computer’s sound plays', make('span', '', svg(ICON.updown, 'updown')), outputs), row('sliders', 'grey', 'Volume of each app', '', make('span', '', svg(ICON.updown, 'updown')), () => mixSheet())); }
  draw();
}
function outputs() { openSheet('Play sound on', box => { const g = group(...sound.outputs.map(o => choice(outName(o), o.id === sound.output, async () => { closeSheet(); if (o.id === sound.output) return; await ask('/api/output', { id: o.id }); due = 0; }, o.name === outName(o) ? '' : o.name.replace(outName(o), '').replace(/[()]/g, '').replace(/^\d+ - /, '').trim()))); g.setAttribute('role', 'radiogroup'); box.append(g); }); }
const sendLevel = newest(v => api('/api/volume', { level: v }).catch(e => fail(e.message)));
$('level').oninput = e => { holdLevel = Date.now() + 1500; setLevel(e.target.value); $('vol').classList.remove('off'); sendLevel(+e.target.value); };
$('mute').onclick = async () => { await ask('/api/volume', { muted: !sound?.muted }); due = 0; };
for (const [id, what] of [['prev', 'previous'], ['toggle', 'toggle'], ['next', 'next']]) $(id).onclick = async () => { buzz(10); await ask('/api/play', { what }); await nap(250); due = 0; };

/* ---------- touchpad: sent at once on the open line; movements are only added together when the Wi-Fi can't keep up ---------- */
const queue = []; let pumping = false, held = false;
async function pump() { if (pumping) return; pumping = true; while (queue.length) { if (wired()) { if (wire.bufferedAmount > 1500) { await nap(8); continue; } tell(queue.shift()); continue; } const m = queue.shift(); try { await api(m.u, m.b); } catch (e) { queue.length = 0; if (!e.locked) fail(e.message); } } pumping = false; }
function mouse(b) { const last = queue.at(-1); if (last?.u === '/api/mouse' && !last.b.button && !b.button) { for (const k in b) last.b[k] = (last.b[k] ?? 0) + b[k]; } else queue.push({ u: '/api/mouse', b }); pump(); }
// A place on the computer's screen. While the line is busy, only the newest place matters.
function point(b) { const last = queue.at(-1); if (last?.u === '/api/point' && !last.b.button && !b.button && last.b.screen === b.screen) last.b = b; else queue.push({ u: '/api/point', b }); pump(); }
const press = key => { queue.push({ u: '/api/keys', b: { key } }); pump(); };
const pad = $('surface'), fingers = new Map(); let rest2 = [0, 0, 0, 0], since = 0, far2 = 0, most = 0, lastTap = 0, again2 = false;
const whole = (i, v) => { const t = rest2[i] + v, n = Math.trunc(t); rest2[i] = t - n; return n; };
pad.addEventListener('wheel', e => { e.preventDefault(); mouse({ wheel: Math.round(-e.deltaY), side: Math.round(e.deltaX) }); }, { passive: false }); // a tablet or computer with its own mouse
pad.addEventListener('pointerdown', e => { e.preventDefault(); if (e.pointerType === 'mouse' && e.button === 2) { mouse({ button: 'right' }); return; } try { pad.setPointerCapture(e.pointerId); } catch {} if (!fingers.size) { since = performance.now(); far2 = 0; most = 0; again2 = since - lastTap < 260; } fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp }); most = Math.max(most, fingers.size); pad.classList.add('on', 'used'); });
pad.addEventListener('pointermove', e => {
  const f = fingers.get(e.pointerId); if (!f) return; const dx = e.clientX - f.x, dy = e.clientY - f.y, dt = Math.max(1, e.timeStamp - f.t); f.x = e.clientX; f.y = e.clientY; f.t = e.timeStamp; far2 += Math.hypot(dx, dy); if (far2 < 6) return;
  if (fingers.size === 1 && most === 1) {
    if (again2 && !held) { held = true; buzz(15); mouse({ button: 'left', how: 'down' }); } // tap, then hold and slide: drag
    const k = 1.3 + Math.min(2.4, Math.hypot(dx, dy) / dt * 1.3); const x = whole(0, dx * k), y = whole(1, dy * k); if (x || y) mouse({ x, y });
  } else if (fingers.size === 2) { const w = whole(2, dy * 1.6), s = whole(3, -dx * 1.6); if (w || s) mouse({ wheel: w, side: s }); } // the page follows the fingers, like on the phone
});
function lift(e) {
  if (!fingers.delete(e.pointerId) || fingers.size) return; pad.classList.remove('on'); const n = performance.now();
  if (held) { held = false; mouse({ button: 'left', how: 'up' }); lastTap = 0; return; }
  if (e.type === 'pointerup' && far2 < 10 && n - since < 260) { if (most === 1) { buzz(8); mouse({ button: 'left' }); lastTap = n; return; } if (most === 2) { buzz(15); mouse({ button: 'right' }); } } lastTap = 0;
}
pad.addEventListener('pointerup', lift); pad.addEventListener('pointercancel', lift); pad.addEventListener('contextmenu', e => e.preventDefault());
// The buttons under the pad hold for as long as they are pressed, so a second finger can drag.
for (const [id, button] of [['leftBtn', 'left'], ['rightBtn', 'right']]) { const b = $(id); let on = false; const up = () => { if (!on) return; on = false; b.classList.remove('down'); mouse({ button, how: 'up' }); }; b._up = up;
  b.addEventListener('pointerdown', e => { on = true; b.classList.add('down'); buzz(10); try { b.setPointerCapture(e.pointerId); } catch {} mouse({ button, how: 'down' }); }); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('contextmenu', e => e.preventDefault()); b.onclick = e => { if (e.detail === 0) mouse({ button }); }; }
released = () => { if (held) { held = false; mouse({ button: 'left', how: 'up' }); } fingers.clear(); $('leftBtn')._up(); $('rightBtn')._up(); };

/* ---------- typing: what changes in the box is sent as it happens, so autocorrect and swipe typing work too ---------- */
const typer = $('typer'); let sent = '', typed = '', typing = false;
async function typeOut() { if (typing) return; typing = true; while (typed) { const t = typed.slice(0, 2000); typed = typed.slice(t.length); queue.push({ u: '/api/type', b: { text: t } }); await pump(); while (pumping) await nap(10); } typing = false; }
function diff() {
  const now = typer.value, a = Array.from(sent), b = Array.from(now); let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  typed += '\b'.repeat(a.length - i) + b.slice(i).join(''); sent = now; typeOut(); if (now.endsWith('\n') || now.length > 400) { typer.value = sent = ''; }
}
typer.addEventListener('input', diff); typer.addEventListener('beforeinput', e => { if (e.inputType === 'deleteContentBackward' && !typer.value) { typed += '\b'; typeOut(); } });
typer.addEventListener('keydown', e => { if (e.key === 'Backspace' && !typer.value && e.isTrusted) { typed += '\b'; typeOut(); } });
function stopTyping() { if (typer.hidden) return; typer.blur(); typer.hidden = true; typer.value = sent = ''; body.classList.remove('typing'); $('chips').firstChild.classList.remove('on'); }
function startTyping() { typer.hidden = false; body.classList.add('typing'); $('chips').firstChild.classList.add('on'); typer.focus(); }
const CHIPS = [['', 'keyboard', 'Keyboard'], ['enter', 'Enter'], ['back', 'back', 'Backspace'], ['esc', 'Esc'], ['tab', 'Tab'], ['copy', 'Copy'], ['paste', 'Paste'], ['undo', 'Undo'], ['all', 'Select all'], ['switch', 'Switch app'], ['desktop', 'Desktop'], ['start', 'Start menu'], ['full', 'Full screen'], ['left', '←'], ['up', '↑'], ['down', '↓'], ['right', '→'], ['pgup', 'Page up'], ['pgdn', 'Page down']];
$('chips').append(...CHIPS.map(([k, t, aria]) => { const b = make('button', 'press', ICON[t] ? svg(ICON[t]) : ''); if (!ICON[t]) text(b, t); if (aria) b.setAttribute('aria-label', aria); b.onpointerdown = e => e.preventDefault(); b.onclick = () => { if (k) { buzz(8); press(k); if (!typer.hidden) { typer.value = sent = ''; } } else if (typer.hidden) startTyping(); else stopTyping(); }; return b; }));
for (const b of document.querySelectorAll('[data-key]')) b.onclick = () => { buzz(12); press(b.dataset.key); };

/* ---------- opening things ---------- */
let favs = null, editing = false, startList = null;
const appIcon = (f, tiny) => { const s = make('span', 'app' + (tiny ? ' tiny' : '')); if (f.app) { const i = make('img'); i.alt = ''; i.loading = 'lazy'; i.onerror = () => { s.innerHTML = svg(ICON.cube); }; i.src = '/api/icon?id=' + encodeURIComponent(f.app); s.append(i); } else if (f.url && !tiny) s.append(line('', (f.name[0] ?? '?').toUpperCase(), 'b')); else s.innerHTML = svg(ICON.globe); return s; };
async function loadGrid() { const l = await ask('/api/favourites'); if (l) { favs = l; grid(); } }
function grid() {
  const plus = make('button', 'press', `<span class="app">${svg(ICON.plus)}</span>`); plus.append(line('cut', 'Add')); plus.onclick = addSheet;
  $('grid').replaceChildren(...favs.map(f => { const b = make('button', 'press'); b.append(appIcon(f), line('cut', f.name)); if (editing) { b.append(make('span', 'minus', svg(ICON.minus))); b.setAttribute('aria-label', 'Remove ' + f.name); } b.onclick = async () => { if (editing) { const l = await ask('/api/favourites', { remove: f.key }); if (l) { favs = l; if (!l.length) editing = false; grid(); } return; } buzz(12); await ask('/api/open-it', { key: f.key }, `Opening ${f.name}`); }; return b; }), plus);
  $('edit').hidden = !favs.length; text($('edit'), editing ? 'Done' : 'Edit');
}
$('edit').onclick = () => { editing = !editing; grid(); };
function addSheet() {
  openSheet('Add a button', async box => {
    const f = make('input', 'field'), l = make('div', 'scroll'); f.placeholder = 'Find an app, or type a website'; f.autocapitalize = 'off'; f.autocomplete = 'off'; f.spellcheck = false; f.setAttribute('aria-label', f.placeholder); box.append(f, l); l.innerHTML = `<div class="empty">${SPIN}</div>`;
    const add = async (b, name) => { const r = await ask('/api/favourites', b, `Added ${name}`); if (r) { favs = r; grid(); closeSheet(); } };
    const fill = () => { const q = f.value.trim().toLowerCase(), have = new Set(favs.map(x => x.app)), g = make('div', 'picks'), hits = startList.filter(a => !have.has(a.id) && a.name.toLowerCase().includes(q));
      if (/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/.test(q)) { const b = choice('Add ' + f.value.trim(), null, () => add({ url: f.value.trim() }, f.value.trim()), 'Website'); b.prepend(appIcon({ url: 1 }, true)); g.append(b); }
      g.append(...hits.slice(0, 80).map(a => { const b = choice(a.name, null, () => add({ app: a.id }, a.name)); b.prepend(appIcon({ app: a.id }, true)); return b; })); if (!g.children.length) g.append(line('sub', 'No app with that name. For a website, type its address, like youtube.com.', 'p')), g.firstChild.style.padding = '16px'; l.replaceChildren(g); l.scrollTop = 0; };
    startList ??= await ask('/api/start') ?? null; if (!startList) return closeSheet(); if (l.isConnected) { fill(); f.oninput = fill; }
  });
}

/* ---------- text both ways ---------- */
const link = s => /^(https?:\/\/)?[^\s/.]+(\.[^\s/.]+)+([/?#]\S*)?$/i.test(s.trim()) && !/^[\d.,]+$/.test(s.trim());
$('words').oninput = () => { const v = $('words').value; $('toClip').disabled = !v.trim(); $('toWeb').hidden = !link(v); };
$('toClip').onclick = async () => { if (await ask('/api/clip', { text: $('words').value }, 'Copied. Paste it anywhere on the computer.')) { $('words').value = ''; $('words').oninput(); } };
$('toWeb').onclick = () => ask('/api/web', { url: $('words').value.trim() }, 'Opening it on the computer');
$('fromClip').onclick = async () => {
  const r = await ask('/api/clip'); if (!r) return; const g = $('got'), ok = r.kind === 'text'; g.hidden = false; $('keepIt').hidden = !ok; g.classList.toggle('sub', !ok);
  text(g, ok ? r.text : { secret: 'That came from a password manager, so it stays on the computer.', other: 'The computer has a picture or file copied, not text.', empty: 'Nothing is copied on the computer.' }[r.kind]); if (r.cut) fail('That was very long, so only the first part came over.');
};
$('keepIt').onclick = () => { // browsers only allow the modern way on encrypted pages
  const t = make('textarea'); t.value = $('got').textContent; t.style.cssText = 'position:fixed;opacity:0;top:0'; body.append(t); t.select(); const ok = document.execCommand('copy'); t.remove(); fail(ok ? 'Copied to this device' : 'This browser didn’t allow that. Press and hold the text to copy it.', ok);
};

/* ---------- files both ways ---------- */
let trail = []; const kind = n => /\.(jpe?g|png|gif|webp|heic|bmp|svg)$/i.test(n) ? ['photo', 'green'] : /\.(mp4|mkv|mov|avi|webm)$/i.test(n) ? ['film', 'indigo'] : /\.(mp3|wav|m4a|flac|ogg|opus)$/i.test(n) ? ['note', 'pink'] : ['file', 'grey'];
async function browse(go = trail.at(-1)) {
  const r = await ask('/api/files' + (go ? '?in=' + go.id : '')); if (!r) { if (trail.length) { trail = []; browse(null); } return; }
  text($('where'), trail.length ? trail.map(t => t.name).join(' / ') : 'Get a file from the computer'); const l = [];
  if (trail.length) l.push(row('left', 'grey', 'Back', '', null, () => { trail.pop(); browse(trail.at(-1) ?? null); }));
  for (const f of r.items) l.push(f.folder ? row('folder', 'blue', f.name, '', arrow(), () => { trail.push(f); browse(); }) : row(...kind(f.name), f.name, `${gb(f.size)}, ${new Date(f.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`, null, () => fetchFile(f)));
  if (!r.items.length) l.push(row('folder', 'grey', 'This folder is empty')); if (r.more > 0) l.push(row('warn', 'grey', `${r.more} older not shown`)); $('browse').replaceChildren(...l);
}
async function fetchFile(f) { if (!await ask('/api/files')) return; const a = make('a'); a.href = '/api/file?id=' + f.id; a.download = f.name; body.append(a); a.click(); a.remove(); fail(`Downloading ${f.name}. If Chrome asks, choose Keep.`, true); }
$('pick').onclick = () => { picking = true; };
const jobs = []; let uploading = false;
$('pick').onchange = e => { for (const f of e.target.files) { const r = row(...kind(f.name), f.name, 'Waiting'), m = make('span', 'meter', '<i></i>'), x = make('button', 'x press', svg(ICON.x)); r.querySelector('.what').insertBefore(m, r.querySelector('.foot')); x.setAttribute('aria-label', 'Stop sending ' + f.name); r.querySelector('.stat').append(x); const j = { f, r, say: (t, bad) => { const s = r.querySelector('.foot'); text(s, t); s.classList.toggle('bad', !!bad); }, bar: v => { m.firstChild.style.width = v * 100 + '%'; }, end: () => { m.hidden = true; } }; x.onclick = () => { if (j.over || !j.on) { j.off = true; r.remove(); $('sending').hidden = !$('sending').children.length; } else j.xhr.abort(); }; jobs.push(j); $('sending').append(r); } $('sending').hidden = !$('sending').children.length; e.target.value = ''; upload(); };
async function upload() {
  if (uploading) return; uploading = true; let j;
  while ((j = jobs.shift())) { if (j.off) continue; j.on = true;
    await new Promise(next => { const x = j.xhr = new XMLHttpRequest(), fin = (t, bad) => { j.over = true; j.end(); j.say(t, bad); next(); }; x.open('POST', '/api/file?name=' + encodeURIComponent(j.f.name)); x.setRequestHeader('x-obs-remote', '1'); x.setRequestHeader('content-type', 'application/octet-stream');
      x.upload.onprogress = e => { if (e.lengthComputable) { j.bar(e.loaded / e.total); j.say(`${gb(e.loaded)} of ${gb(e.total)}`); } }; x.onload = () => { let r = {}; try { r = JSON.parse(x.responseText); } catch {} if (x.status === 200) fin('Sent. It’s in Downloads, From phone.'); else fin(r.error ?? 'It didn’t arrive.', 1); }; x.onerror = () => fin('The connection broke. Send it again.', 1); x.onabort = () => fin('Stopped', 1); x.send(j.f); }); }
  uploading = false;
}

/* ---------- how the computer is doing ---------- */
let stats = null; const NAMES = { dwm: 'Windows desktop', 'Memory Compression': 'Windows memory', 'Windows Audio Device Graph Isolation': 'Windows sound', 'laptop': 'This remote', 'Node.js JavaScript Runtime': 'This remote', 'Antimalware Service Executable': 'Windows Security scan', 'Host Process for Windows Services': 'Windows services', 'NVDisplay.Container': 'NVIDIA driver' };
function meter(box, i, icon, name, value, part, note, bad) { // one bar per row, all on the same 0 to 100 scale; the colour only changes with a note that says why
  let r = box.children[i]; if (!r) { r = make('div', 'row'); r.innerHTML = `<div class="stat"><span class="tile grey">${svg(ICON[icon])}</span><span class="what"><span class="line body"><span class="cut"></span><span></span></span><span class="meter"><i></i></span><span class="foot" style="display:block"></span></span></div>`; box.append(r); }
  const [a, b] = r.querySelectorAll('.line span'); text(a, name); text(b, value); const m = r.querySelector('.meter i'); m.style.width = Math.max(1.5, Math.min(100, part)) + '%'; m.className = bad; const f = r.querySelector('.foot'); text(f, note); f.hidden = !note; f.classList.toggle('bad', bad === 'hot');
}
async function loadStats() {
  const [s, a] = await Promise.all([api('/api/status'), api('/api/apps').catch(() => null)]); stats = s; const box = $('stats'); let i = 0;
  if (s.battery !== null) { const low = !s.plugged && s.battery <= 20; meter(box, i++, 'battery', 'Battery', s.battery + '%', s.battery, s.charging ? 'Charging' : s.plugged ? 'Plugged in' : low ? 'Low, plug it in' : s.left > 0 ? `About ${mins(s.left * 1000)} left` : 'On battery', low ? 'hot' : 'good'); }
  const busy = v => v >= 90 ? 'Working very hard' : ''; meter(box, i++, 'chip', 'Processor', s.cpu + '%', s.cpu, busy(s.cpu), s.cpu >= 90 ? 'warm' : ''); if (a?.gpu != null) meter(box, i++, 'cube', 'Graphics', a.gpu + '%', a.gpu, busy(a.gpu), a.gpu >= 90 ? 'warm' : '');
  meter(box, i++, 'memory', 'Memory', `${s.memoryGB} of ${s.memoryTotalGB} GB`, s.memory, s.memory >= 90 ? 'Nearly full. Closing an app helps.' : '', s.memory >= 90 ? 'warm' : '');
  s.disks.forEach((d, k) => { const used = (1 - d.free / d.total) * 100; meter($('disks'), k, 'disk', `Drive ${d.name}`, `${gb(d.free)} free`, used, used > 95 ? 'Nearly full' : '', used > 95 ? 'hot' : used > 85 ? 'warm' : ''); }); draw();
}
async function loadApps() {
  const { apps } = await api('/api/apps'); if (!here('laptop/apps') || $('busy').matches(':active')) return;
  $('busy').replaceChildren(...apps.map(a => { const r = make('div', 'row'), s = make('div', 'stat'), w = make('span', 'what'), n = line('body cut', NAMES[a.name] ?? a.name), f = line('foot cut', `Processor ${a.cpu < 1 ? '<1' : Math.round(a.cpu)}%${a.gpu >= 1 ? `, graphics ${a.gpu}%` : ''}, ${gb(a.memory)}`); n.style.display = f.style.display = 'block'; w.append(n, f); s.append(w); if (a.close) { const b = make('button', 'small press'); b.style.margin = 0; text(b, 'Close'); b.setAttribute('aria-label', 'Close ' + a.name); b.onclick = () => closeSheetFor(a); s.append(b); } r.append(s); return r; }));
}
function closeSheetFor(a, stuck) {
  openSheet(stuck ? `${a.name} is still open` : `Close ${a.name}?`, box => {
    if (!st.pin?.open) { const g = make('div', 'gate'); box.append(g); pinPad(g, () => closeSheetFor(a, stuck)); return; }
    box.append(line('sub ask', stuck ? 'It may be asking about unsaved work on the computer. Forcing it to close loses anything unsaved.' : 'It closes the normal way, so it can still ask about unsaved work.', 'p'));
    const b = make('button', 'btn headline press' + (stuck ? ' danger' : '')); text(b, stuck ? 'Force it to close' : 'Close it'); b.onclick = async () => { b.disabled = true; text(b, 'Closing'); const r = await ask('/api/close', { key: a.key, force: !!stuck }); due = 0; if (r && !r.closed && !stuck) return closeSheetFor(a, true); closeSheet(); if (r?.closed) fail(`Closed ${a.name}`, true); else if (r) fail(`${a.name} is still open.`); };
    const c = make('button', 'btn plain headline press'); text(c, 'Cancel'); c.onclick = () => closeSheet(); box.append(b, c);
  });
}

/* ---------- power ---------- */
const POWERS = [['lock', 'grey', 'Lock', 'Your apps keep running', () => ask('/api/lock', {}, 'The computer is locked')], ['dark', 'grey', '', '', async () => { await ask('/api/dark', { on: !st.dark }); }], ['sun', 'orange', 'Brightness', 'Each monitor on its own', () => lightSheet()], ['clock', 'orange', 'Turn off later', 'After some time, or when downloads finish', laterSheet],
  ['moon', 'indigo', 'Sleep', '', () => openBye('sleep')], ['restart', 'orange', 'Restart', '', () => openBye('restart')], ['off', 'redt', 'Turn off', '', () => openBye('off')]];
$('powers').append(...POWERS.map(([i, c, n, s, f]) => row(i, c, n || 'Dark screens', s, null, f)));
function laterSheet() {
  openSheet('Turn off', box => { const set = (b, t) => async () => { closeSheet(); const r = await ask('/api/later', b); if (r) { take(r); fail(t, true); scrollTo(0, 0); } };
    box.append(group(...[[15, '15 minutes'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours']].map(([m, t]) => choice('In ' + t, null, set({ minutes: m }, `It turns off in ${t}`)))), group(choice('When downloads finish', null, set({ downloads: true }, 'It waits for your downloads'), 'After 3 minutes with nothing downloading or installing'))); });
}
$('unplan').onclick = async () => { const r = await ask('/api/later/cancel', {}); if (r) take(r); };
extra = () => {
  const l = st?.later; $('plan').hidden = !l; if (l) { text($('planTitle'), planLeft()); text($('planText'), l.left !== null ? 'The computer warns a minute before, and can cancel it' : l.quiet ? `Quiet for ${mins(l.quiet)} of 3 min` : l.down === null ? 'Checking what is downloading' : `Downloading at ${(l.down / 1e6).toFixed(1)} MB/s`); }
  const d = $('powers').children[1], w = d.querySelectorAll('.what span'); text(w[0], st?.dark ? 'Bring the screens back' : 'Dark screens'); text(w[1], st?.dark ? 'They are black now' : 'Black until you touch the mouse or keyboard'); w[1].hidden = false; text($('powers').children[0].querySelectorAll('.what span')[1], st?.locked ? 'It is locked now' : 'Your apps keep running');
};
document.addEventListener('visibilitychange', () => { if (!document.hidden) { picking = false; due = 0; } });
