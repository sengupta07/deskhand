// Use from anywhere, without opening anything to the internet. The phone comes in through the owner's own private
// tunnel (Tailscale). This only ever answers one device there: the paired phone, signed in to the same account as this computer.
import { execFile } from 'node:child_process';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import os from 'node:os';
const CLI = `${process.env.ProgramFiles}\\Tailscale\\tailscale.exe`, v4 = a => (a || '').replace(/^::ffff:/, '');
const inTunnel = ip => { const p = ip.split('.').map(Number); return p.length === 4 && p[0] === 100 && p[1] >= 64 && p[1] < 128; };
const networks = () => Object.entries(os.networkInterfaces()).flatMap(([name, l]) => l.map(x => ({ ...x, name }))).filter(x => !x.internal);
const six = a => { a = a.split('%')[0]; const [l, r] = a.split('::'), x = l ? l.split(':') : [], y = r ? r.split(':') : []; return [...x, ...(r === undefined ? [] : Array(Math.max(0, 8 - x.length - y.length)).fill('0')), ...y].map(h => parseInt(h, 16)).slice(0, 4).join(); }; // which network an IPv6 address is in
const toInt = ip => ip.split('.').reduce((a, b) => a * 256 + +b, 0);
const ask = () => new Promise((ok, no) => execFile(CLI, ['status', '--json'], { windowsHide: true, timeout: 5000, maxBuffer: 8e6 }, (e, out) => { try { ok(JSON.parse(out)); } catch { no(e ?? new Error('No answer from Tailscale.')); } }));
// Does Windows let the tunnel reach this? Set up adds a rule called Deskhand for it.
const rule = () => new Promise(ok => execFile('netsh.exe', ['advfirewall', 'firewall', 'show', 'rule', 'name=Deskhand'], { windowsHide: true, timeout: 5000 }, (e, out) => ok(!e && String(out).includes('100.64.0.0'))));

export class Away extends EventEmitter {
  constructor({ file, status = ask, wall = rule, nets = networks, now = Date.now, log = () => {} }) {
    super(); Object.assign(this, { file, status, wall, nets, now, log }); this.known = new Map(); this.saw = null;
    try { this.set = JSON.parse(readFileSync(file, 'utf8')); } catch { this.set = { on: false, wrong: 0, last: null }; }
  }
  save() { writeFileSync(this.file + '.tmp', JSON.stringify(this.set)); renameSync(this.file + '.tmp', this.file); this.emit('state'); }
  address() { return this.nets().find(n => /tailscale/i.test(n.name) && inTunnel(n.address))?.address; }
  covers(sock) { const a = this.address(); return !!a && v4(sock.localAddress) === a && inTunnel(v4(sock.remoteAddress)); }
  get active() { return this.set.on; }
  turn(on) { this.set = { ...this.set, on, wrong: 0 }; this.known.clear(); this.save(); this.log('from anywhere: ' + (on ? 'on' : 'off')); }
  // Who is at the other end? Only the owner's own devices count: none that were shared, tagged or have expired.
  async check(ip) {
    ip = v4(ip); const no = { ok: false, home: false, node: null }; if (!this.active) return no;
    const old = this.known.get(ip); if (old && old.until > this.now()) return old;
    let r = no;
    try {
      const s = await this.status(), me = s.Self, p = Object.values(s.Peer ?? {}).find(x => x.TailscaleIPs?.includes(ip));
      if (s.BackendState === 'Running' && p?.ID && me?.UserID && p.UserID === me.UserID && p.ID !== me.ID && !p.Tags?.length && !me.Tags?.length && !p.ShareeNode && !p.Expired) r = { ok: true, node: p.ID, home: this.near(p.CurAddr) };
    } catch (e) { this.log('tunnel: ' + e.message); }
    if (!this.active) return no; if (this.known.size > 50) this.known.clear(); if (r.ok && r.home !== this.seenHome) { this.seenHome = r.home; this.log('phone: ' + (r.home ? 'at home' : 'away from home')); } r = { ...r, until: this.now() + (r.ok && !r.home ? 2e3 : 10e3) }; this.known.set(ip, r); return r; // away: look again soon, so coming home shows at once
  }
  last(ip) { return (this.active && this.known.get(v4(ip))) || { ok: false, home: false, node: null }; }
  near(addr) { // straight over the home Wi-Fi, not from outside
    const mine = this.nets().filter(n => !/tailscale/i.test(n.name)), s6 = /^\[([0-9a-f:]+)(?:%[^\]]*)?\]:\d+$/i.exec(addr ?? '')?.[1], ip = /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(addr ?? '')?.[1];
    if (s6) return mine.some(n => n.family === 'IPv6' && six(n.address) === six(s6));
    return !!ip && mine.some(n => { if (n.family === 'IPv6') return false; const m = toInt(n.netmask); return ((toInt(ip) & m) >>> 0) === ((toInt(n.address) & m) >>> 0); });
  }
  wrong() { this.set.wrong++; if (this.set.wrong >= 5) { this.log('five wrong PINs from away'); this.turn(false); return true; } this.save(); return false; }
  used() { this.set.wrong = 0; this.set.last = new Date(this.now()).toISOString(); this.save(); }
  // For the computer's own page: is Tailscale here, signed in, let through by Windows, and is the owner's phone in it?
  async look() {
    if (this.saw && this.saw.until > this.now()) return this.saw; let state = 'missing', phone = 'none', home = null;
    try {
      const s = await this.status(); state = s.BackendState === 'Running' && this.address() ? 'ready' : 'signin';
      const mine = state === 'ready' ? Object.values(s.Peer ?? {}).filter(p => p.UserID === s.Self?.UserID && /^(android|ios)$/i.test(p.OS ?? '') && !p.Expired) : []; if (mine.length) phone = mine.some(p => p.Online) ? 'on' : 'off';
      const at = mine.filter(p => p.Online && p.CurAddr); if (at.length) home = at.some(p => this.near(p.CurAddr)); // null: not known yet
      if (state === 'ready' && !(this.open ||= await this.wall())) state = 'blocked';
    } catch (e) { if (e.code !== 'ENOENT') state = 'signin'; }
    return this.saw = { state, phone, home, until: this.now() + 2000 };
  }
  async state() { return (await this.look()).state; }
}
