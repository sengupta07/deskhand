// Starts laptop.exe (the Windows side) and asks it things, one line of JSON at a time.
import { EventEmitter } from 'node:events';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export class Laptop extends EventEmitter {
  constructor({ exe, notes, log = () => {} }) { super(); Object.assign(this, { exe, notes, log }); this.waiting = new Map(); this.next = 1; this.dark = this.locked = false; this.tries = 0; }
  start() {
    const p = this.p = spawn(this.exe, [this.notes], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    p.on('error', e => { this.log('laptop.exe: ' + e.message); this.gone(p); }); p.on('exit', () => this.gone(p)); p.stdin.on('error', () => {});
    createInterface({ input: p.stdout }).on('line', l => {
      let m; try { m = JSON.parse(l); } catch { return; }
      if (m.event) { if (m.event === 'dark' || m.event === 'locked') this[m.event] = m.on; return this.emit(m.event, m); }
      const w = this.waiting.get(m.id); if (!w) return; this.waiting.delete(m.id); clearTimeout(w.t);
      if (m.error) w.no(new Error(m.error)); else { this.tries = 0; w.ok(m.value); }
    });
  }
  gone(p) {
    if (this.p !== p) return; this.p = null; this.locked = false; if (this.dark) { this.dark = false; this.emit('dark', { on: false }); }
    for (const w of this.waiting.values()) { clearTimeout(w.t); w.no(new Error('The computer didn’t answer. Try again.')); } this.waiting.clear();
    if (this.stopped) return; if (this.tries === 0) this.log('laptop.exe stopped, starting it again');
    setTimeout(() => { if (!this.p && !this.stopped) this.start(); }, Math.min(60e3, 1000 * 2 ** this.tries++)).unref?.();
  }
  stop() { this.stopped = true; this.p?.stdin.end(); }
  call(what, args = {}, ms = 10000) {
    return new Promise((ok, no) => {
      if (!this.p) return no(new Error('The computer side of the remote isn’t running.'));
      const id = this.next++, t = setTimeout(() => { this.waiting.delete(id); no(new Error('The computer didn’t answer. Try again.')); }, ms);
      this.waiting.set(id, { ok, no, t }); this.p.stdin.write(JSON.stringify({ ...args, id, do: what }) + '\n');
    });
  }
}
