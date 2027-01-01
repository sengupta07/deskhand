// The computer's screen, replay, marks and timer, windows, routines, volumes and brightness.
const LENGTH = { 15: '15 seconds', 30: '30 seconds', 60: 'minute', 120: '2 minutes', 300: '5 minutes' }, lasts = n => `last ${LENGTH[n] ?? n + ' seconds'}`, full = n => (n === 60 ? '1 ' : '') + LENGTH[n];
const span = m => m < 60 ? `${m} minutes` : m === 60 ? '1 hour' : `${m / 60} hours`;
const only = (el, sig, fn) => { if (el.dataset.sig === sig || el.matches(':active')) return; el.dataset.sig = sig; fn(); }; // redraws a list only when it changed
const updown = () => make('span', '', svg(ICON.updown, 'updown')), waiting = () => make('div', 'empty', SPIN);
const save = (url, name) => { const a = make('a'); a.href = url; a.download = name ?? ''; body.append(a); a.click(); a.remove(); };

/* ---------- the computer's screen: tap where you look ---------- */
const glass = $('glass'), desk = $('deskPic'), spot = $('spot'), pts = new Map(); let desks = null, deskAt = null, zoom = 1, tx = 0, ty = 0, bw = 0, bh = 0, fit = '', mode = '', p0, holdT, pinch, tapped = { t: 0 };
deskWant = () => here('control/desk') && st?.pin?.open && !st.locked && deskAt !== null ? { screen: deskAt } : false;
const limit = (v, size, room) => size <= room ? (room - size) / 2 : Math.min(0, Math.max(room - size, v));
function settle() { const W = glass.clientWidth, H = glass.clientHeight; tx = limit(tx, bw * zoom, W); ty = limit(ty, bh * zoom, H); desk.style.transform = `translate(${tx}px,${ty}px) scale(${zoom})`; }
fitted = () => {
  const W = glass.clientWidth, H = glass.clientHeight, s = [W, H, (desk.width / desk.height).toFixed(3)].join(); if (!W || !H || s === fit) return; fit = s;
  const k = Math.min(W / desk.width, H / desk.height), cx = bw ? (W / 2 - tx) / (bw * zoom) : .5, cy = bh ? (H / 2 - ty) / (bh * zoom) : .5; bw = desk.width * k; bh = desk.height * k; desk.style.width = bw + 'px'; desk.style.height = bh + 'px'; tx = W / 2 - cx * bw * zoom; ty = H / 2 - cy * bh * zoom; settle();
};
new ResizeObserver(() => fitted()).observe(glass);
const local = e => { const r = glass.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }, clamp1 = v => Math.max(0, Math.min(1, v));
const share1 = p => ({ x: (p.x - tx) / (bw * zoom), y: (p.y - ty) / (bh * zoom) }), onPic = s => s.x >= 0 && s.x <= 1 && s.y >= 0 && s.y <= 1;
const go = (p, more = {}) => { const s = share1(p); point({ screen: deskAt, x: +clamp1(s.x).toFixed(5), y: +clamp1(s.y).toFixed(5), ...more }); };
function pulse1(p, c = '') { spot.className = 'spot'; spot.style.left = p.x + 'px'; spot.style.top = p.y + 'px'; void spot.offsetWidth; spot.className = 'spot on ' + c; }
const two = () => { const [a, b] = [...pts.values()]; return { d: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
glass.addEventListener('pointerdown', e => {
  if (e.target.closest('button') || deskAt === null || st?.locked) return; e.preventDefault(); const p = local(e); try { glass.setPointerCapture(e.pointerId); } catch {}
  if (e.pointerType === 'mouse') { if (e.button > 2 || e.button === 1 || !onPic(share1(p))) return; mode = e.button ? 'mouse right' : 'mouse left'; return go(p, { button: e.button ? 'right' : 'left', how: 'down' }); }
  pts.set(e.pointerId, p); clearTimeout(holdT);
  if (pts.size === 1) { p0 = { ...p, lx: p.x, ly: p.y }; mode = onPic(share1(p)) ? 'wait' : 'done'; if (mode === 'wait') holdT = setTimeout(() => { if (mode === 'wait') { mode = 'held'; buzz(18); pulse1(p0, 'big'); } }, 420); }
  else if (pts.size === 2) { if (mode === 'drag') go(p0, { button: 'left', how: 'up' }); mode = 'pinch'; pinch = { ...two(), zoom, tx, ty }; }
});
glass.addEventListener('pointermove', e => {
  if (e.pointerType === 'mouse') { const p = local(e); if (deskAt !== null && !st?.locked && (mode || onPic(share1(p)))) go(p); return; }
  if (!pts.has(e.pointerId)) return; const p = local(e); pts.set(e.pointerId, p);
  if (mode === 'pinch' && pts.size === 2) { const n = two(); zoom = Math.max(1, Math.min(6, pinch.zoom * n.d / pinch.d)); tx = n.x - (pinch.x - pinch.tx) * zoom / pinch.zoom; ty = n.y - (pinch.y - pinch.ty) * zoom / pinch.zoom; return settle(); }
  const far = Math.hypot(p.x - p0.x, p.y - p0.y);
  if (mode === 'wait' && far > 8) { clearTimeout(holdT); mode = 'scroll'; go(p0); }
  if (mode === 'held' && far > 6) { mode = 'drag'; go(p0, { button: 'left', how: 'down' }); }
  if (mode === 'drag') { go(p); p0 = { ...p0, x: p.x, y: p.y }; }
  if (mode === 'scroll') { const k = (desks[deskAt]?.width ?? 1920) / (bw * zoom) * 1.2, w = whole(2, (p.y - p0.ly) * k), s = whole(3, -(p.x - p0.lx) * k); p0.lx = p.x; p0.ly = p.y; if (w || s) mouse({ wheel: w, side: s }); } // what is under the finger follows it
});
function off(e) {
  if (e.pointerType === 'mouse') { if (mode.startsWith('mouse')) { go(local(e), { button: mode.slice(6), how: 'up' }); mode = ''; } return; }
  if (!pts.delete(e.pointerId)) return; clearTimeout(holdT); const was = mode, real = e.type === 'pointerup'; mode = pts.size ? 'done' : '';
  if (was === 'drag') return go(p0, { button: 'left', how: 'up' }); if (!real) return;
  if (was === 'held') return go(p0, { button: 'right' });
  if (was === 'wait') { const n = performance.now(), again = n - tapped.t < 380 && Math.hypot(p0.x - tapped.p.x, p0.y - tapped.p.y) < 26, p = again ? tapped.p : { x: p0.x, y: p0.y }; tapped = again ? { t: 0 } : { t: n, p }; buzz(8); pulse1(p); go(p, { button: 'left' }); } // two taps close together are a double click
}
glass.addEventListener('pointerup', off); glass.addEventListener('pointercancel', off); glass.addEventListener('contextmenu', e => e.preventDefault());
glass.addEventListener('wheel', e => { e.preventDefault(); if (deskAt !== null) mouse({ wheel: Math.round(-e.deltaY), side: Math.round(e.deltaX) }); }, { passive: false });
{ const before = released; released = () => { before(); if (mode === 'drag') go(p0, { button: 'left', how: 'up' }); if (mode.startsWith('mouse')) go(p0 ?? { x: tx, y: ty }, { button: mode.slice(6), how: 'up' }); clearTimeout(holdT); pts.clear(); mode = ''; }; }
async function loadDesks() {
  const l = await ask('/api/screens'); if (!l?.length) return; desks = l; if (deskAt === null || !l[deskAt]) deskAt = Math.max(0, l.findIndex(s => s.main));
  const box = $('deskList'); $('deskSeg').hidden = l.length < 2; for (const x of box.querySelectorAll('label')) x.remove(); box.dataset.at = '';
  box.append(...l.map(s => { const a = make('label'), i = make('input'); i.type = 'radio'; i.name = 'desk'; i.checked = s.index === deskAt; i.onchange = () => { deskAt = s.index; zoom = 1; fit = ''; pictured = 0; desk.getContext('2d').clearRect(0, 0, 9999, 9999); mark(box); see(); draw(); }; a.append(i, s.name); return a; })); mark(box); see();
}
function setBig(on) {
  if (body.classList.contains('big') === on) return; body.classList.toggle('big', on); $('deskBig').innerHTML = svg(ICON[on ? 'small' : 'big']); $('deskBig').setAttribute('aria-label', on ? 'Leave full screen' : 'Full screen'); zoom = 1;
  if (on) document.documentElement.requestFullscreen?.({ navigationUI: 'hidden' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  fitted();
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) setBig(false); }); document.addEventListener('keydown', e => { if (e.key === 'Escape' && body.classList.contains('big')) setBig(false); });
$('deskBig').innerHTML = svg(ICON.big); $('deskBig').onclick = () => setBig(!body.classList.contains('big'));
$('deskType').innerHTML = svg(ICON.keyboard); $('deskType').onclick = () => { if (typer.hidden) startTyping(); else stopTyping(); };

/* ---------- a picture of the screen, kept on this device ---------- */
$('shots').append(row('shot', 'indigo', 'Screenshot of the computer', 'Saves it to this device', null, async () => {
  if (st?.locked) return fail('The computer is locked, so there is nothing to see.'); const l = await ask('/api/screens'); if (!l) return; const take1 = s => { save('/api/screenshot?screen=' + s.index); fail('Saving the screenshot. If the browser asks, choose Keep.', true); };
  if (l.length === 1) return take1(l[0]); openSheet('Which screen?', box => box.append(group(...l.map(s => choice(s.name, null, () => { closeSheet(); take1(s); }, `${s.width} × ${s.height}${s.main ? ', main screen' : ''}`)))));
}));

/* ---------- replay, marks, and stopping by itself ---------- */
const flip = () => make('span', 'switch', '<i></i>');
{ const r = row('replay', 'indigo', 'Instant replay', ' ', flip(), () => act('/api/replay', { on: !(st.replay || st.waits) })); r.firstChild.setAttribute('role', 'switch'); $('replayBox').append(r, row('clock', 'grey', 'How far back', ' ', updown(), () => openSheet('Keep the last', box => { const g = group(...Object.keys(LENGTH).map(n => choice(full(+n), +n === st.seconds, () => { closeSheet(); if (+n !== st.seconds) act('/api/replay', { on: true, seconds: +n }); }))); g.setAttribute('role', 'radiogroup'); box.append(g); }))); }
$('timerBox').append(row('clock', 'orange', 'Stop by itself', ' ', updown(), () => openSheet(st.recording ? 'Stop recording in' : 'Stop the next recording after', box => { const now = st.stop?.minutes ?? 0, g = group(...[0, 5, 10, 15, 30, 60, 120, 180].map(m => choice(m ? span(m) : 'Never', m === now, () => { closeSheet(); act('/api/stop-after', { minutes: m }); }))); g.setAttribute('role', 'radiogroup'); const s = make('div', 'scroll'); s.append(g); box.append(s); })));
$('markNow').innerHTML = svg(ICON.flag) + '<span>Mark moment</span>'; $('markNow').onclick = async () => { buzz(20); const r = await ask('/api/mark', {}); if (r) { take(r); fail(`Marked at ${time(r.marks.at(-1))}`, true); } };
$('obsBox').append(row('off', 'grey', 'Close OBS', ' ', null, () => { buzz(10); act(st.obs === 'open' ? '/api/close-obs' : '/api/open', {}); }));
$('anywhere').append(row('globe', 'blue', 'Away from home', ' ', null, () => st.anywhere.on ? pickSheet('Away from home') : fail('Turn it on at the computer: open Deskhand from the Start menu there.')));
function pickSheet(name) { const off = row('off', 'grey', 'Turn it off', st.anywhere.far ? 'This cuts you off right away' : 'Turn it on again at the computer', null, async () => { $('sheet').close(); const j = await ask('/api/away-off', {}); if (j) take(j); }); text($('sheetName'), name); const l = make('div', 'list flat'); l.append(off); $('picks').replaceChildren(l); $('sheet').showModal(); }
async function clip() { buzz(20); const b = [$('clipNow'), $('saveClip')]; b.forEach(x => { x.disabled = true; }); const r = await ask('/api/replay/save', {}); b.forEach(x => { x.disabled = false; }); if (r) fail(`Saved ${r.file}`, true); }
$('clipNow').innerHTML = svg(ICON.replay) + '<span></span>'; $('clipNow').onclick = $('saveClip').onclick = clip;
extra2 = () => {
  if (!st) return; const rec = view === 'recording', words = (el, a, b) => { const s = el.querySelectorAll('.what span'); text(s[0], a); text(s[1], b); s[1].hidden = !b; };
  $('quick').hidden = !rec; // the first page stays plain until a recording runs $('markNow').hidden = !rec; $('clipNow').hidden = !st.replay; text($('clipNow').lastChild, `Save ${st.seconds < 60 ? `last ${st.seconds} s` : lasts(st.seconds)}`);
  const [a, b] = $('replayBox').children, sw = a.firstChild, busy = st.busy === 'replay'; sw.setAttribute('aria-checked', !!(st.replay || st.waits)); sw.disabled = busy; words(a, 'Instant replay', busy ? 'One moment' : st.replay ? `Keeping the ${lasts(st.seconds)}` : st.waits ? 'Starts when OBS opens' : 'Save what just happened'); b.hidden = !st.replay; words(b, 'How far back', full(st.seconds ?? 30));
  $('saveClip').hidden = !st.replay; text($('saveClip'), `Save the ${lasts(st.seconds)}`); $('clipText').hidden = !st.replay || !st.clip; text($('clipText'), `Last saved: ${st.clip}`);
  const l = st.stop; words($('timerBox').firstChild, 'Stop by itself', !l ? 'Never' : l.left === null ? `The next recording stops after ${span(l.minutes)}` : `In ${mins(Math.max(0, l.left - (st.paused ? 0 : Date.now() - got)))}`);
  const up = st.obs === 'open', o = $('obsBox').firstChild; o.firstChild.disabled = rec || !!st.busy; words(o, up || st.busy === 'closing' ? 'Close OBS' : 'Open OBS', st.busy === 'closing' ? 'Closing' : st.busy === 'opening' ? 'Opening' : rec ? 'Stop the recording first' : up ? 'Record opens it again when you need it' : 'OBS is closed');
  const w = st.anywhere; $('anywhere').hidden = !w; if (w) words($('anywhere').firstChild, 'Away from home', w.far ? 'You are away from home now' : w.on ? w.last ? `On, last used away ${new Date(w.last).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'On, asks for your PIN each time' : 'Off');
  const m = st.marks ?? []; text($('markCap'), m.length ? rec ? 'Marks in this recording' : 'Marks in the last recording' : 'While recording, Mark moment saves a place you can jump to later.'); $('markBox').hidden = !m.length;
  only($('markBox'), m.join(), () => $('markBox').replaceChildren(...m.map((t, i) => row('flag', 'orange', `Mark ${i + 1}`, '', line('side', time(t))))));
  for (const c of document.querySelectorAll('.round1')) { const on = st.routine?.key === c.dataset.key; c.classList.toggle('on', on); text(c.querySelector('.foot'), on ? `Step ${st.routine.at} of ${st.routine.of}` : c.dataset.small); }
  if (here('control/desk')) veil($('deskVeil'), st.locked ? ['lock', 'The computer is locked', 'Sign in on the computer first.'] : !wired() || Date.now() - pictured > 2500 ? ['spin', 'Waiting for the picture'] : null);
};

/* ---------- open windows ---------- */
async function loadWins() {
  if (!st?.pin?.open) return; const r = await api('/api/windows'); if (!here('control/open')) return; const l = r.windows; $('winCap').hidden = $('wins').hidden = !l.length;
  only($('wins'), JSON.stringify(r), () => $('wins').replaceChildren(...l.map(w => {
    const i = make('span', 'app tiny'); if (w.icon) { const m = make('img'); m.alt = ''; m.onerror = () => { i.innerHTML = svg(ICON.cube); }; m.src = '/api/window-icon?id=' + w.icon; i.append(m); } else i.innerHTML = svg(ICON.cube);
    const e = row(i, '', w.title, [w.app, w.small ? 'minimised' : r.screens.length > 1 && r.screens[w.screen], w.front && 'in front'].filter(Boolean).join(', '), null, async () => { buzz(10); await ask('/api/front', { key: w.key }, 'It’s in front now'); due = 0; });
    if (r.screens.length > 1) { const b = make('button', 'x press move', svg(ICON.move)); b.setAttribute('aria-label', `Move ${w.title} to the other screen`); b.onclick = async () => { buzz(10); const x = await ask('/api/move', { key: w.key }); if (x) fail(`Moved to ${x.name}`, true); due = 0; }; e.append(b); } return e;
  })));
}
LOAD['control/open'] = [2500, loadWins];

/* ---------- routines ---------- */
const STEP = { app: ['cube', 'blue', s => `Open ${s.name}`, 'Open an app'], web: ['globe', 'blue', s => `Open ${s.name}`, 'Open a website'], scene: ['film', 'indigo', s => `Scene ${s.name}`, 'Switch OBS scene'], record: ['record', 'redt', () => 'Start recording'], stop: ['stop', 'redt', () => 'Stop recording'], replay: ['replay', 'indigo', () => 'Turn on instant replay'],
  volume: ['laptop', 'pink', s => `Volume ${s.level}%`, 'Set the volume'], output: ['laptop', 'pink', s => `Sound on ${s.name}`, 'Choose where sound plays'], dark: ['dark', 'grey', () => 'Dark screens'], lock: ['lock', 'grey', () => 'Lock the computer'], wait: ['clock', 'orange', s => `Wait ${s.seconds} seconds`, 'Wait a moment'] };
let rounds = [];
async function loadRounds() { const l = await ask('/api/routines'); if (l) { rounds = l; drawRounds(); } }
function drawRounds() {
  const plus = make('button', 'newround press', svg(ICON.plus)); plus.append(line('headline', rounds.length ? 'New' : 'New routine')); plus.onclick = () => editRound({ name: '', steps: [] });
  $('rounds').replaceChildren(...rounds.map(r => { const c = make('div', 'round1'), b = make('button', 'press', svg(ICON.bolt)), t = make('span'); c.dataset.key = r.key; c.dataset.small = `${r.steps.length} ${r.steps.length === 1 ? 'step' : 'steps'}`; t.append(line('headline cut', r.name), line('foot', c.dataset.small)); b.append(t); b.onclick = async () => { buzz(15); if (await ask('/api/routine', { key: r.key })) fail(`${r.name} is done`, true); };
    const e = make('button', 'x press', svg(ICON.dots)); e.setAttribute('aria-label', `Change ${r.name}`); e.onclick = () => editRound(structuredClone(r)); c.append(b, e); return c; }), plus); draw();
}
function editRound(r) {
  openSheet(r.key ? 'Change routine' : 'New routine', box => {
    const f = make('input', 'field'), l = make('div', 'scroll'), b = make('button', 'btn headline press'); f.placeholder = 'Name, like Start gaming'; f.maxLength = 30; f.value = r.name; f.setAttribute('aria-label', 'Name'); f.oninput = () => { r.name = f.value; ready(); }; text(b, 'Save');
    const ready = () => { b.disabled = !r.name.trim() || !r.steps.length; }, steps = () => { const g = make('div', 'picks');
      g.append(...r.steps.map((s, i) => { const [icon, colour, say] = STEP[s.do], e = make('div', 'step'), up = make('button', 'x press', svg('<path d="M5 15l7-7 7 7"/>')), x = make('button', 'x press', svg(ICON.x)); up.setAttribute('aria-label', 'Move up'); x.setAttribute('aria-label', 'Remove'); up.disabled = !i; up.onclick = () => { r.steps.splice(i - 1, 0, ...r.steps.splice(i, 1)); steps(); }; x.onclick = () => { r.steps.splice(i, 1); steps(); }; e.append(make('span', 'tile ' + colour, svg(ICON[icon])), line('body cut', say(s)), up, x); return e; }));
      if (r.steps.length < 12) g.append(choice(r.steps.length ? 'Add another step' : 'Add a step', null, () => addStep(r), '', 'act')); l.replaceChildren(g); ready(); };
    b.onclick = async () => { b.disabled = true; const x = await ask('/api/routines', r); if (x) { rounds = x; drawRounds(); closeSheet(); } else ready(); }; steps(); box.append(f, l, b);
    if (r.key) { const d = make('button', 'btn plain headline press'); text(d, 'Delete'); d.style.color = 'var(--red)'; d.onclick = async () => { const x = await ask('/api/routines', { remove: r.key }, `Deleted ${r.name}`); if (x) { rounds = x; drawRounds(); closeSheet(); } }; box.append(d); }
  });
}
function addStep(r) {
  const add = s => { r.steps.push(s); editRound(r); }, list = (title, items) => openSheet(title, box => { const s = make('div', 'scroll'); s.append(group(...items)); box.append(s); });
  const more = {
    app: () => openSheet('Open an app', async box => { const f = make('input', 'field'), l = make('div', 'scroll'); f.placeholder = 'Find an app'; f.autocomplete = 'off'; f.spellcheck = false; f.setAttribute('aria-label', f.placeholder); l.append(waiting()); box.append(f, l); startList ??= await ask('/api/start') ?? null; if (!startList) return editRound(r);
      const fill = () => { const q = f.value.trim().toLowerCase(), g = group(...startList.filter(a => a.name.toLowerCase().includes(q)).slice(0, 80).map(a => { const b = choice(a.name, null, () => add({ do: 'app', id: a.id, name: a.name })); b.prepend(appIcon({ app: a.id }, true)); return b; })); if (!g.children.length) { g.append(line('sub', 'No app with that name.', 'p')); g.firstChild.style.padding = '16px'; } l.replaceChildren(g); }; if (l.isConnected) { fill(); f.oninput = fill; } }),
    web: () => openSheet('Open a website', box => { const f = make('input', 'field'), b = make('button', 'btn headline press'); f.placeholder = 'youtube.com'; f.autocapitalize = 'off'; f.autocomplete = 'off'; f.spellcheck = false; f.setAttribute('aria-label', 'Website'); text(b, 'Add'); b.disabled = true; f.oninput = () => { b.disabled = !link(f.value); }; b.onclick = () => add({ do: 'web', url: f.value.trim(), name: f.value.trim() }); box.append(f, b); }),
    scene: () => st.scenes?.length ? list('Switch to', st.scenes.map(n => choice(n, null, () => add({ do: 'scene', name: n })))) : fail('Open OBS first, so its scenes can be listed.'),
    volume: () => list('Volume', [0, 10, 25, 50, 75, 100].map(v => choice(v + '%', null, () => add({ do: 'volume', level: v })))),
    output: async () => { const s = await ask('/api/media'); if (s) list('Play sound on', s.outputs.map(o => choice(outName(o), null, () => add({ do: 'output', id: o.id, name: outName(o) })))); },
    wait: () => list('Wait', [2, 5, 10, 20, 30, 60].map(n => choice(`${n} seconds`, null, () => add({ do: 'wait', seconds: n })))) };
  list('Add a step', Object.entries(STEP).map(([k, [icon, colour, say, name]]) => { const b = choice(name ?? say({}), null, () => more[k] ? more[k]() : add({ do: k })); b.prepend(make('span', 'tile ' + colour, svg(ICON[icon]))); return b; }));
}

/* ---------- sliders in a sheet: each app's volume, each monitor's brightness ---------- */
function slider(name, small, level, send, icon, muted, mute) {
  const e = make('div', 'slide1'), h = make('div', 'line'), o = line('sub', level + '%', 'output'), v = make('div', 'vol'), i = make('input'); h.append(line('body cut', name), o); i.type = 'range'; i.min = 0; i.max = 100; i.value = level; i.style.setProperty('--v', level + '%'); i.setAttribute('aria-label', name); v.classList.toggle('off', !!muted);
  const b = make(mute ? 'button' : 'span', 'round' + (mute ? ' press' : ''), svg(ICON[icon])), push = newest(x => send(x).catch(x => fail(x.message))); i.oninput = () => { i.style.setProperty('--v', i.value + '%'); text(o, i.value + '%'); if (muted) face(muted = false); push(+i.value); };
  const face = m => { v.classList.toggle('off', m); b.classList.toggle('on', m); b.innerHTML = svg(ICON[m ? 'mute' : icon]); b.setAttribute('aria-pressed', m); }; if (mute) { b.setAttribute('aria-label', 'Mute ' + name); face(!!muted); b.onclick = async () => { const m = !muted; if (await ask(...mute(m))) face(muted = m); }; }
  v.append(b, i); e.append(h); if (small) e.append(line('foot', small)); e.append(v); return e;
}
function mixSheet() { openSheet('Volume of each app', async box => { const l = make('div', 'scroll'); l.append(waiting()); box.append(l); const r = await ask('/api/mixer'); if (!l.isConnected) return; if (!r) return closeSheet();
  l.replaceChildren(...r.length ? r.map(a => slider(NAMES[a.name] ?? a.name, a.playing ? 'Playing now' : '', a.level, level => api('/api/mix', { key: a.key, level }), 'laptop', a.muted, muted => ['/api/mix', { key: a.key, muted }])) : [line('sub ask', 'No app is using sound right now. Start something, then open this again.', 'p')]); }); }
function lightSheet() { openSheet('Brightness', async box => { const l = make('div', 'scroll'); l.append(waiting()); box.append(l); const r = await ask('/api/lights'); if (!l.isConnected) return; if (!r) return closeSheet();
  l.replaceChildren(...r.length ? r.map(m => slider(m.name, '', m.level, level => api('/api/light', { key: m.key, level }), 'sun')) : [line('sub ask', 'These screens don’t let the computer change their brightness. On a monitor, look for DDC/CI in its own menu.', 'p')]); }); }

entered2 = () => { if (!here('control/desk')) setBig(false); if (!st?.pin?.open) return; if (here('control/desk')) { fit = ''; loadDesks(); requestAnimationFrame(() => fitted()); } if (here('control/open')) loadRounds(); };
open();
