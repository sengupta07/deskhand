// Turn off later: after some minutes, or once downloads and updates have gone quiet.
import { EventEmitter } from 'node:events';
const QUIET = 180e3, WARN = 60e3, NET = 250e3, DISK = 5e6; // three quiet minutes: under 2 Mbit/s coming in, and little being written

export class Later extends EventEmitter {
  constructor({ laptop, power, log = () => {}, now = Date.now, every = 1000 }) { super(); Object.assign(this, { laptop, power, log, now, every }); this.p = null; laptop.on('keep', () => { this.log('planned turn-off cancelled on the computer'); this.cancel(); }); }
  state() { const p = this.p; return p && { kind: p.kind, left: p.at ? Math.max(0, p.at - this.now()) : null, down: p.down ?? null, quiet: p.since ? this.now() - p.since : 0 }; }
  start({ minutes, downloads }) {
    if (!downloads && !(minutes >= 1 && minutes <= 720)) throw new Error('Choose between 1 minute and 12 hours.');
    this.cancel(); const t = this.now(); this.p = downloads ? { kind: 'downloads', checked: 0 } : { kind: 'time', at: t + minutes * 60e3 }; this.p.seen = t;
    this.laptop.call('awake', { on: true }).catch(() => {}); this.timer = setInterval(() => this.tick().catch(e => this.log('later: ' + e.message)), this.every); this.log('turn-off planned: ' + (downloads ? 'after downloads' : minutes + ' min')); this.emit('state');
  }
  cancel() {
    if (!this.p) return; clearInterval(this.timer); if (this.p.warned) this.laptop.call('notice', { seconds: 0 }).catch(() => {}); this.p = null;
    this.laptop.call('awake', { on: false }).catch(() => {}); this.emit('state');
  }
  async tick() {
    const p = this.p, t = this.now(); if (!p || this.busy) return;
    // The computer was asleep meanwhile. Turning it off the moment someone wakes it would be a nasty surprise.
    if (t - p.seen > 90e3) { this.log('planned turn-off dropped: the computer slept'); return this.cancel(); } p.seen = t;
    if (p.kind === 'downloads' && t - p.checked >= 5000) {
      p.checked = t; this.busy = true; let s; try { s = await this.laptop.call('status'); } catch { s = null; } finally { this.busy = false; } if (this.p !== p) return;
      if (s) { p.down = s.down; const quiet = s.down < NET && s.writing < DISK; if (!quiet) { p.since = 0; if (p.at) { p.at = 0; p.warned = false; this.laptop.call('notice', { seconds: 0 }).catch(() => {}); } } else { p.since ||= t; if (!p.at && t - p.since >= QUIET) p.at = t + WARN; } this.emit('state'); }
    }
    if (!p.at) return; const left = p.at - t;
    if (left <= WARN && !p.warned) { p.warned = true; this.laptop.call('notice', { seconds: Math.ceil(left / 1000) }).catch(() => {}); this.emit('state'); }
    if (left <= 0) { clearInterval(this.timer); this.p = null; this.laptop.call('awake', { on: false }).catch(() => {}); this.emit('state'); await this.power.turnOff(); }
  }
}
