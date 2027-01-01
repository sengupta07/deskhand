// One line kept open per device (a WebSocket): touchpad and keys come in without waiting for answers,
// pictures go out as OBS makes them. Same rules as the rest: paired devices only, and the PIN for input.
import { createHash } from 'node:crypto';
const INPUT = new Set(['/api/mouse', '/api/point', '/api/keys', '/api/type']), LIMIT = 65536;
const SIZES = [[960, 70], [640, 62], [480, 50]]; // a slow link gets smaller pictures, not late ones
const nap = ms => new Promise(r => setTimeout(r, ms));

// Just enough of RFC 6455: short masked messages in, text or binary out.
export function socket(req, sock, { message, closed }) {
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`);
  sock.setNoDelay(true); sock.setTimeout(0);
  let buf = Buffer.alloc(0), heard = Date.now(), over = false;
  const send = (op, data = '') => {
    if (over || !sock.writable) return; const b = Buffer.isBuffer(data) ? data : Buffer.from(data), n = b.length;
    const h = n < 126 ? Buffer.from([0x80 | op, n]) : n < 65536 ? Buffer.from([0x80 | op, 126, n >> 8, n & 255]) : (() => { const x = Buffer.alloc(10); x[0] = 0x80 | op; x[1] = 127; x.writeBigUInt64BE(BigInt(n), 2); return x; })();
    sock.cork(); sock.write(h); if (n) sock.write(b); sock.uncork();
  };
  const end = () => { if (over) return; over = true; clearInterval(beat); sock.destroy(); closed(); };
  const beat = setInterval(() => { if (Date.now() - heard > 25e3) end(); else send(9); }, 8000); beat.unref();
  sock.on('close', end); sock.on('error', end); sock.on('end', end);
  sock.on('data', d => {
    heard = Date.now(); buf = buf.length ? Buffer.concat([buf, d]) : d;
    while (!over && buf.length >= 2) {
      const op = buf[0] & 15, short = buf[1] & 127; let n = short, at = 2;
      if (short === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; }
      if (short === 127 || !(buf[1] & 128) || !(buf[0] & 128) || n > LIMIT) return end(); // too long, unmasked or in pieces: not our page
      if (buf.length < at + 4 + n) return;
      const mask = buf.subarray(at, at + 4), body = Buffer.from(buf.subarray(at + 4, at + 4 + n)); for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
      buf = buf.subarray(at + 4 + n);
      if (op === 8) { send(8); return end(); } if (op === 9) send(10, body); if (op === 1) { let m; try { m = JSON.parse(body.toString('utf8')); } catch { return end(); } if (m && typeof m === 'object') message(m); }
    }
  });
  return { say: o => send(1, JSON.stringify(o)), picture: b => send(2, b), end };
}

export function device(req, sock, { phone, routes, lock, obs, laptop, screens, barred = () => false, log = () => {}, gone = () => {} }) {
  let seeing = false, widths = null, shape = '', shaped = '', pumping = false, over = false, size = 0, quick = 0, last = null, lastAt = 0, wake = null, toldAt = 0; const sent = [], held = new Set(), moves = [];
  const input = async (u, b) => {
    const route = routes[`POST ${u}`]; if (!route) return;
    if (!lock.use(phone.id)) return line.say({ locked: true });
    if ((u === '/api/mouse' || u === '/api/point') && b.button) { if (b.how === 'down') held.add(b.button); else held.delete(b.button); }
    try { await route.run(b); } catch (e) { if (Date.now() - toldAt > 1000) { toldAt = Date.now(); line.say({ error: e.message }); } }
  };
  const line = socket(req, sock, {
    message: m => {
      if (INPUT.has(m.u)) return input(m.u, m.b && typeof m.b === 'object' ? m.b : {});
      if (m.got && sent.length) {
        const late = Date.now() - sent.shift(); wake?.();
        if (late > 180) { quick = 0; size = Math.min(SIZES.length - 1, size + 1); } else if (late < 70 && ++quick > 150) { quick = 0; size = Math.max(0, size - 1); }
      }
      if ('see' in m) { // true: what OBS records. { screen: 0 }: the computer's own screen, which needs the PIN
        const n = m.see?.screen, want = m.see === true ? 'obs' : Number.isInteger(n) && n >= 0 && n < 16 ? n : false;
        if (want !== false && (want === 'obs' ? barred() : !lock.use(phone.id))) { seeing = false; return line.say({ locked: true }); }
        seeing = want; last = null; moves.length = 0; line.say({ now: want === false ? null : want }); wake?.(); if (seeing !== false) pump(); }
    },
    closed: () => { // never leave a mouse button pressed because the Wi-Fi went away
      over = true; seeing = false; wake?.(); for (const button of held) Promise.resolve(routes['POST /api/mouse'].run({ button, how: 'up' })).catch(() => {}); gone(); } });
  // While much is moving, pictures are smaller and come quickly. When it is calm they are full size, so text is sharp.
  async function desk(index, rate) {
    if (!lock.use(phone.id)) throw Object.assign(new Error('Locked.'), { locked: true }); if (laptop.locked) throw new Error('The computer is locked.');
    if (!widths) { const l = await laptop.call('screens'); widths = l.map(s => s.width); setTimeout(() => { widths = null; }, 10e3).unref?.(); }
    const w = widths[index]; if (!w) { widths = null; throw new Error('That screen isn’t connected any more.'); } obs.saw?.();
    const t = Date.now(); while (moves.length && t - moves[0] > 1000) moves.shift(); let usual = 0; while (w >> usual > 1920) usual++;
    const calm = size ? moves.length < 1 : moves.length < 6; const level = calm && !rate.size ? 0 : Math.min(3, usual + Math.max(size, rate.size)), q = calm ? 72 : 62; shape = `${index}/${level}/${q}`; return screens.frame(index, level, q, rate.gap * .4);
  }
  async function pump() {
    if (pumping) return; pumping = true; let next = performance.now();
    while (seeing !== false && !over) {
      if (sent.length >= 3) { await new Promise(r => { wake = r; setTimeout(r, 4000); }); wake = null; if (sent.length && Date.now() - sent[0] > 4000) sent.length = 0; next = performance.now(); continue; }
      const rate = obs.rate?.() ?? { gap: 33, size: 0 }, [w, q] = SIZES[Math.max(size, rate.size)];
      try {
        if (barred()) throw Object.assign(new Error('Locked.'), { locked: true }); const from = seeing, b = from === 'obs' ? await obs.frame(w, q, rate.gap * .6) : await desk(from, rate); if (over) break; if (from !== seeing) { last = null; continue; }
        if (last?.equals(b)) { if (Date.now() - lastAt > 800) { lastAt = Date.now(); line.say({ same: true }); } }
        else { last = b; lastAt = Date.now(); if (shape === shaped) moves.push(lastAt); shaped = shape; sent.push(lastAt); line.picture(b); }
      } catch (e) { last = null; if (e.locked) { seeing = false; line.say({ locked: true }); break; } line.say({ nothing: true }); await nap(700); }
      next = Math.max(next + rate.gap, performance.now() - rate.gap); const left = next - performance.now(); // keeps the average right although Windows timers are coarse
      if (left > 1) await nap(left); else await new Promise(setImmediate);
    }
    pumping = false; if (seeing !== false && !over) pump();
  }
  return { id: phone.id, end: line.end };
}
