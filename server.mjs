import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { createSecureContext } from 'node:tls';
import { X509Certificate } from 'node:crypto';
import os from 'node:os';
import { readFileSync } from 'node:fs';
import { qrSvg } from './qr.mjs';
import { more } from './more.mjs';
import { device } from './live.mjs';

const pub = f => readFileSync(new URL('./public/' + f, import.meta.url));
const FILES = { '/': ['index.html', 'text/html; charset=utf-8'], '/app.css': ['app.css', 'text/css; charset=utf-8'], '/app.js': ['app.js', 'text/javascript; charset=utf-8'], '/tabs.js': ['tabs.js', 'text/javascript; charset=utf-8'], '/extras.js': ['extras.js', 'text/javascript; charset=utf-8'], '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon-192.png': ['icon-192.png', 'image/png'], '/icon-512.png': ['icon-512.png', 'image/png'], '/inter.woff2': ['inter.woff2', 'font/woff2'] };
const toInt = ip => ip.split('.').reduce((a, b) => a * 256 + +b, 0);
export const v4 = a => (a || '').replace(/^::ffff:/, '');
export const isLoopback = a => /^127\./.test(v4(a)) || a === '::1';
export const addresses = () => Object.entries(os.networkInterfaces()).flatMap(([name, l]) => l.map(x => ({ ...x, name }))).filter(x => x.family === 'IPv4' && !x.internal);
export function onOwnNetwork(ip, nets = addresses()) {
  ip = v4(ip); if (isLoopback(ip)) return true;
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return false;
  return nets.some(n => { const m = toInt(n.netmask); return ((toInt(ip) & m) >>> 0) === ((toInt(n.address) & m) >>> 0); });
}
export const mainAddress = () => { const a = addresses(); return (a.find(x => /wi-?fi|wlan/i.test(x.name)) ?? a.find(x => !/vEthernet|virtual|vmware|wsl|tailscale/i.test(x.name)))?.address; };

export function createApp({ obs, power, auth, port, log = () => {}, laptop, lock, share, later, favourites, routines, screens, tls, away, renew, guide }) {
  const routes = laptop ? more({ obs, laptop, power, lock, share, later, favourites, routines, log, away, changed: () => push() }) : { 'POST /api/off': { state: true, run: () => power.turnOff() } };
  const host = os.hostname().toLowerCase();
  const streams = new Set(), lines = new Set();
  const send = (res, code, body, type = 'application/json', extra = {}) => {
    res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', ...extra });
    res.end(Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body));
  };
  const read = (req, max = 2000) => new Promise((ok, no) => { let b = ''; req.setEncoding('utf8'); req.on('data', d => { b += d; if (b.length > max) { no(new Error('Too long.')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { no(new Error('Bad request.')); } }); });
  const passed = new Set(), shut = (id, far) => { if (!far) return false; if (!lock?.isOpen(id)) passed.delete(id); return !passed.has(id); }; // a PIN typed at home doesn't count outside, so
  // // from outside the home nothing at all is shown before the PIN
  const snapshot = (id, far) => shut(id, far) ? JSON.stringify({ shut: true, pin: { set: !!lock?.has(), open: false } }) : JSON.stringify({ ...(away && { anywhere: { on: away.active, last: away.set.last, far: !!far } }), ...obs.state(), power: power.state, laptop: os.hostname(), ...(laptop && { later: later.state(), routine: routes.round?.now ?? null, dark: laptop.dark, locked: !!laptop.locked, keeps: laptop.keeps !== false, pin: { set: lock.has(), open: lock.isOpen(id) } }) });
  const push = () => { for (const s of streams) s.res.write(`data: ${snapshot(s.id, s.far?.())}\n\n`); };
  const levels = l => { const m = `event: levels\ndata: ${JSON.stringify(l)}\n\n`; for (const s of streams) if (!shut(s.id, s.far?.()) && s.res.writableLength < 16000) s.res.write(m); }; // skip a phone that stopped reading
  obs.on('state', push); obs.on('levels', levels); power.on('state', push); later?.on('state', push); away?.on('state', push); laptop?.on('dark', push); laptop?.on('locked', push);
  const finish = s => { streams.delete(s); s.res.end(); }; // out of the list first, so nothing is written to a page that was just closed
  const dropFar = () => { for (const s of streams) if (s.ip) finish(s); for (const l of lines) if (l.ip) l.end(); };
  const drop = id => { for (const s of streams) if (s.id === id) finish(s); for (const l of lines) if (l.id === id) l.end(); };
  // While a page is open from outside, keep asking who it is: signing the phone out of the tunnel ends it within seconds.
  const recheck = async () => { for (const s of [...streams, ...lines]) if (s.ip) { const v = await away.check(s.ip); if (!v.ok || v.node !== s.node) { if (s.res) finish(s); else s.end(); } } };
  const cut = () => { if (!away.active) dropFar(); }; away?.on('state', cut);
  const beat = setInterval(() => { push(); if (away) recheck().catch(() => {}); }, 3000); beat.unref();

  const known = h => ['localhost', '127.0.0.1', host, host + '.local', ...addresses().map(a => a.address)].includes(h);
  // With a certificate, a phone counts only over the link it was paired on: once it is paired encrypted, nothing is accepted in the open.
  const via = req => away?.covers(req.socket) ? away.last(req.socket.remoteAddress) : null, faraway = req => { const v = via(req); return !!v && !v.home; };
  const enc = req => !!req.socket.encrypted, web = req => enc(req) ? 'https' : 'http';
  const paired = req => { const p = auth.check(keyOf(req)), v = via(req); return p && !!p.secure === enc(req) && (p.node ?? null) === (v?.node ?? null) ? p : null; }; // a key made for the tunnel is worth nothing outside it, or on another device in it
  // Lax, so the key also comes along when the phone opens the installed app. Other sites gain nothing: everything under /api/ refuses them (see below).
  const keep = (req, token) => ({ 'set-cookie': `${enc(req) ? '__Host-' : ''}obsremote=${token}; Path=/; ${enc(req) ? 'Secure; ' : ''}HttpOnly; SameSite=Lax; Max-Age=34560000` }), keyOf = req => (enc(req) ? /(?:^|;\s*)__Host-obsremote=([\w-]+)/ : /(?:^|;\s*)obsremote=([\w-]+)/).exec(req.headers.cookie ?? '')?.[1];
  const told = new Map(), turned = (req, tunnel) => { if (req.url !== '/' || req.method !== 'GET') return; const m = `no answer: opened over ${tunnel ? 'the tunnel' : 'Wi-Fi'}, ${enc(req) ? 'encrypted' : 'not encrypted'}, ${keyOf(req) ? 'with a key that is not valid here' : 'without a key'}`; if (Date.now() - (told.get(m) ?? 0) > 60e3) { told.set(m, Date.now()); log(m); } }; // why a page stayed empty, at most once a minute each
  const OPENLY = ['/secure', '/cert', '/inter.woff2', '/icon-192.png']; // all that a phone being set up can get without encryption
  const handle = async (req, res) => {
    try {
      const from = req.socket.remoteAddress, tunnel = !!away?.covers(req.socket), v = tunnel && await away.check(from), local = !tunnel && isLoopback(from), far = tunnel && !v.home;
      if (tunnel ? !v.ok || !enc(req) : !onOwnNetwork(from)) return req.socket.destroy();
      if (!local && !paired(req) && (!auth.welcome() || far || (tls && !enc(req) && !(req.method === 'GET' && OPENLY.includes(req.url))))) return turned(req, tunnel), req.socket.destroy(); // no answer at all to anyone but the owner's phone
      // Refuse unknown host names, so a web page elsewhere can't aim a made-up name at this computer.
      const h = (req.headers.host ?? '').toLowerCase().replace(/:\d+$/, '');
      if (!known(h)) return send(res, 421, { error: 'Unknown address.' });
      const { pathname: url, searchParams } = new URL(req.url, 'http://x');

      if (url.startsWith('/api/') && url !== '/api/ping' && !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'])) return send(res, 403, { error: 'Refused.' });
      if (req.method === 'GET') {
        if (url === '/api/ping') return send(res, 200, { ok: true, ...((auth.welcome() || paired(req)) && { host }) }, undefined, { 'access-control-allow-origin': '*' });
        if (tls && url === '/secure') return send(res, 200, String(pub('secure.html')).replace('TUNNEL', String(!!(away?.active && away.address()))).replace('AT', JSON.stringify([...(away?.active && away.address() ? [`https://${away.address()}:${port}`] : []), `https://${host}.local:${port}`, ...(mainAddress() ? [`https://${mainAddress()}:${port}`] : [])])), 'text/html; charset=utf-8', { 'content-security-policy': `default-src 'self' 'unsafe-inline'; connect-src https:; frame-ancestors 'none'; base-uri 'none'` });
        if (tls && url === '/cert') return send(res, 200, tls.ca, 'application/x-x509-ca-cert', { 'content-disposition': 'attachment; filename="Deskhand.crt"' });
        if (FILES[url]) return send(res, 200, pub(FILES[url][0]), FILES[url][1],
          url === '/' ? { ...(paired(req) && keep(req, keyOf(req))), 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; connect-src 'self' " + (enc(req) ? `wss://${req.headers.host}` : `http://${host}.local:${port} ws://${req.headers.host}`) } : url === '/inter.woff2' ? { 'cache-control': 'max-age=31536000, immutable' } : {});
      } else if (req.method === 'POST') {
        const o = req.headers.origin;
        if (req.headers['x-obs-remote'] !== '1' || (o && o !== `${web(req)}://${req.headers.host}`)) return send(res, 403, { error: 'Refused.' });
      } else return send(res, 405, { error: 'Not allowed.' });

      if (url.startsWith('/pair')) { // the PIN is only ever shown on the computer itself
        if (!local || !['localhost', '127.0.0.1'].includes(h)) return send(res, 403, 'Open this page on the computer.', 'text/plain');
        if (url === '/pair') return send(res, 200, pub('pair.html'), 'text/html; charset=utf-8');
        if (url === '/pair/state') {
          const open = auth.door(), pin = auth.currentPin(), ip = mainAddress(), link = ip && `http://${ip}:${port}/${tls ? 'secure' : ''}`;
          return send(res, 200, { open, pin, link: open ? link : '', qr: pin && link ? qrSvg(tls ? link : `${link}#${pin}`) : '', print: tls && open ? print : undefined, tls: !!tls, lock: !!lock?.has(), away: away && { ...await away.look(), until: undefined, on: away.active, last: away.set.last }, phones: auth.phones.map(({ id, name, added, secure }) => ({ id, name, added, secure: !!secure })) });
        }
        if (url === '/pair/open' && req.method === 'POST') { // a new phone needs the PIN the owner chose
          const { pin } = await read(req); try { if (!lock?.has()) throw new Error('No PIN was chosen yet. Choose one on your phone, or remove it here.'); lock.unlock('pairing', String(pin)); lock.close('pairing'); const all = [mainAddress(), away?.active && away.address()].filter(Boolean), c = tls && new X509Certificate(tls.cert); if (tls && all.length && all.some(a => !c.checkIP(a))) { tls = renew(all); useCert(); } } catch (e) { log('pairing stays closed: ' + e.message); return send(res, 403, { error: e.message }); }
          auth.openDoor(); return send(res, 200, { ok: true });
        }
        if (url === '/pair/guide' && req.method === 'POST' && guide) { guide(); return send(res, 200, { ok: true }); } // opens the step of Set up that installs and signs in
        if (url === '/pair/away' && req.method === 'POST' && away) { // turning it on makes a certificate that also names the tunnel's address, so the phone pairs once more
          const { pin, on } = await read(req);
          if (on) {
            try { if (auth.phones.length) { if (!lock?.has()) throw new Error('Choose a PIN on your phone first: open Control there.'); lock.unlock('pairing', String(pin)); lock.close('pairing'); } const s = await away.state(); if (s !== 'ready') throw new Error(s === 'blocked' ? 'Windows is still blocking it. Choose Allow first.' : 'Sign in to Tailscale on this computer first.'); tls = renew([mainAddress(), away.address()].filter(Boolean)); useCert(); }
            catch (e) { log('from anywhere stays off: ' + e.message); return send(res, 403, { error: e.message }); }
            away.turn(true); auth.openDoor();
          } else { away.turn(false); dropFar(); }
          return send(res, 200, { ok: true });
        }
        if (url === '/pair/remove' && req.method === 'POST') { // starting over: the phone, its PIN, and its open pages all go
          for (const p of [...auth.phones]) { auth.remove(p.id); drop(p.id); } lock?.forget(); push(); log('phone removed on the computer'); return send(res, 200, { ok: true });
        }
      }
      if (url === '/api/pair' && req.method === 'POST') {
        if (tls && !enc(req)) return send(res, 403, { error: 'Pairing only works over the encrypted link. Scan the code on the computer again.' });
        const { pin, name } = await read(req), before = auth.phones, old = before.map(p => p.id), r = auth.pair(pin, name, enc(req) ? { secure: true, ...(net.isIP(h) && { byIp: true }), ...(tunnel && { node: v.node }) } : {});
        if (r.error) { log('wrong or old PIN from ' + v4(from)); return send(res, 403, r); }
        log('device paired' + (enc(req) ? ', encrypted' : '')); old.forEach(drop); if (enc(req) && before.some(p => !p.secure)) lock?.forget(); // the old PIN was sent in the open, so a new one is chosen
        return send(res, 200, { ok: true }, undefined, keep(req, r.token));
      }
      if (url.startsWith('/api/')) {
        const phone = paired(req);
        if (!phone) return send(res, 401, { error: 'This device is not paired.' });
        if (url === '/api/state') return send(res, 200, snapshot(phone.id, far));
        if (url === '/api/unlock' && far && req.method === 'POST') {
          const { pin } = await read(req); try { lock.unlock(phone.id, String(pin)); passed.add(phone.id); away.used(); log('opened from away'); return send(res, 200, snapshot(phone.id, far)); }
          catch (e) { log('wrong PIN from away'); if (away.wrong()) { lock.close(phone.id); dropFar(); return req.socket.destroy(); } return send(res, 409, { error: e.message }); }
        }
        if (!far) passed.delete(phone.id);
        if (shut(phone.id, far)) return send(res, 423, { error: 'Enter your PIN first.' }); if (far && req.method === 'POST') lock.use(phone.id);
        if (url === '/api/events') {
          if (streams.size > 20) return send(res, 503, { error: 'Too many open pages.' });
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
          const s = { res, id: phone.id, far: () => faraway(req), ...(tunnel && { ip: from, node: v.node }) }; streams.add(s); req.on('close', () => { streams.delete(s); obs.watch(streams.size); if (far) setTimeout(() => { if (![...streams].some(x => x.id === s.id)) lock.close(s.id); }, 60e3).unref(); });
          res.write(`data: ${snapshot(phone.id, far)}\n\n`); return obs.watch(streams.size);
        }
        if (url === '/api/frame' && req.method === 'GET') {
          try { return send(res, 200, await obs.frame(), 'image/jpeg', { 'cross-origin-resource-policy': 'same-origin' }); }
          catch { return send(res, 503, { error: 'No picture.' }); }
        }
        const act = { '/api/open': () => obs.open(), '/api/start': () => obs.startRecording(), '/api/stop': () => obs.stopRecording(), '/api/scene': b => obs.setScene(b.name),
          '/api/device': b => obs.setDevice(b.input, b.id), '/api/restart-camera': () => obs.restartCamera(), '/api/screen': b => obs.setScreen(b.id), '/api/unmute': b => obs.unmute(b.input) }[url];
        if (act && req.method === 'POST') {
          const body = await read(req);
          try { await act(body); return send(res, 200, snapshot(phone.id, far)); }
          catch (e) { log(url + ': ' + e.message); return send(res, 409, { error: e.message }); }
        }
        const route = Object.hasOwn(routes, `${req.method} ${url}`) && routes[`${req.method} ${url}`];
        if (route) {
          if (route.pin && !lock.use(phone.id)) return send(res, 423, { error: 'Enter your PIN first.' });
          try {
            if (route.stream) { const r = await route.stream(req, res, searchParams); lock.use(phone.id); return r ? send(res, 200, r) : undefined; }
            if (route.raw) { const [b, type, cache] = await route.raw(res, searchParams); return send(res, 200, b, type, { 'cross-origin-resource-policy': 'same-origin', ...(cache && { 'cache-control': cache }) }); }
            const r = await route.run(req.method === 'POST' ? await read(req, route.max) : {}, phone, searchParams); if (route.state) push();
            return send(res, 200, route.state ? snapshot(phone.id, far) : r ?? null);
          } catch (e) { if (req.method === 'POST') log(`${url}: ${e.message}`); if (res.headersSent) return res.destroy(); return send(res, 409, { error: e.code && /^E[A-Z]+$/.test(e.code) ? 'The computer couldn’t use that file. It may be open in another app.' : e.message }, undefined, req.complete ? {} : { connection: 'close' }); }
        }
      }
      send(res, 404, { error: 'Not found.' });
    } catch (e) { log('error: ' + e.message); if (!res.headersSent) send(res, 400, { error: 'Bad request.' }); }
  };
  const upgrade = (req, sock) => { // browsers always say which page is asking, so a page from anywhere else is refused
    sock.on('error', () => {}); const no = code => sock.end(`HTTP/1.1 ${code}\r\nConnection: close\r\n\r\n`);
    try {
      const h = (req.headers.host ?? '').toLowerCase();
      const v = via(req); if (v ? !v.ok || !enc(req) || !paired(req) : !onOwnNetwork(req.socket.remoteAddress) || (!isLoopback(req.socket.remoteAddress) && !paired(req))) return sock.destroy();
      if (!known(h.replace(/:\d+$/, '')) || (req.headers.origin ?? '').toLowerCase() !== `${web(req)}://${h}`) return no('403 Forbidden');
      if (req.url !== '/api/live' || (req.headers.upgrade ?? '').toLowerCase() !== 'websocket' || !req.headers['sec-websocket-key']) return no('404 Not Found');
      const phone = paired(req); if (!phone) return no('401 Unauthorized'); if (lines.size > 20) return no('503 Service Unavailable');
      if (shut(phone.id, faraway(req))) return no('423 Locked');
      const l = device(req, sock, { phone, barred: () => shut(phone.id, faraway(req)), routes, lock, obs, laptop, screens, log, gone: () => lines.delete(l) }); if (v) Object.assign(l, { ip: req.socket.remoteAddress, node: v.node }); lines.add(l);
    } catch (e) { log('live: ' + e.message); sock.destroy(); }
  };
  const plain = http.createServer(handle).on('upgrade', upgrade); plain.requestTimeout = 0; // a large file may take longer than five minutes
  let server = plain, print = null, useCert = () => {};
  if (tls) { // one door for both: the first byte tells an encrypted visitor from an open one
    let ctx, byNumber; const name = `${host}.local`;
    const safe = https.createServer({ minVersion: 'TLSv1.3', SNICallback: (n, cb) => n.toLowerCase() === name ? cb(null, ctx) : cb(new Error('not this computer')) }, handle).on('upgrade', upgrade).on('tlsClientError', (e, s) => s.destroy()); safe.requestTimeout = 0;
    useCert = () => { ctx = createSecureContext({ key: tls.key, cert: tls.cert, minVersion: 'TLSv1.3' }); print = new X509Certificate(tls.ca).fingerprint256; byNumber = null; }; useCert();
    const all = new Set(); server = net.createServer(async s => {
      const tunnel = !!away?.covers(s); if (!tunnel && !onOwnNetwork(s.remoteAddress)) return s.destroy(); all.add(s); s.on('close', () => all.delete(s)); s.on('error', () => {}); s.setTimeout(8000, () => s.destroy());
      if (tunnel) { const v = await away.check(s.remoteAddress); if (!v.ok || !(auth.phones.some(p => p.node === v.node) || (v.home && auth.welcome())) || s.destroyed) return s.destroy(); } // not one byte to any other device
      s.once('data', d => {
        s.pause(); s.setTimeout(0); s.removeAllListeners('timeout'); s.unshift(d); if (d[0] !== 0x16) { plain.emit('connection', s); return process.nextTick(() => s.resume()); }
        const want = tunnel || auth.welcome() || auth.phones.some(p => p.byIp && !p.node); if (want !== byNumber) { byNumber = want; safe.setSecureContext(want ? { key: tls.key, cert: tls.cert, minVersion: 'TLSv1.3' } : { minVersion: 'TLSv1.3' }); } // without the right name, only a phone that needs it learns whose computer this is
        safe.emit('connection', s);
      });
    }); server.closeAllConnections = () => { for (const s of all) s.destroy(); };
  }
  server.on('close', () => { clearInterval(beat); for (const l of lines) l.end(); obs.off('state', push); obs.off('levels', levels); power.removeListener('state', push); later?.off('state', push); away?.off('state', push); away?.off('state', cut); laptop?.off('dark', push); laptop?.off('locked', push); });
  return server;
}
