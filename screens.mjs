// The live picture of the computer's own screen. A second laptop.exe does the work, and only runs while someone is looking.
import { spawn } from 'node:child_process';
const IDLE = 15e3, SLOW = 6000;

export class Screens {
  constructor({ exe, args = ['screens'], log = () => {}, idle = IDLE }) { Object.assign(this, { exe, args, log, idle }); this.waiting = []; this.shots = new Map(); }
  start() {
    const p = this.p = spawn(this.exe, this.args, { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }); let parts = [], have = 0;
    p.on('error', () => this.gone(p)); p.on('exit', () => this.gone(p)); p.stdin.on('error', () => {});
    p.stdout.on('data', d => { // one byte: picture or problem, four bytes: how long, then that
      parts.push(d); have += d.length;
      while (have >= 5) {
        if (parts[0].length < 5) parts = [Buffer.concat(parts)]; const need = 5 + parts[0].readUInt32LE(1); if (have < need) return;
        const all = parts.length > 1 ? Buffer.concat(parts) : parts[0], b = all.subarray(5, need), w = this.waiting.shift(); parts = all.length > need ? [all.subarray(need)] : []; have -= need;
        clearTimeout(w?.t); if (all[0] === 1) w?.ok(b); else w?.no(new Error(b.toString('utf8')));
      }
    });
  }
  gone(p) { if (this.p !== p) return; this.p = null; for (const w of this.waiting.splice(0)) { clearTimeout(w.t); w.no(new Error('The screen picture stopped.')); } }
  stop() { clearTimeout(this.sleep); const p = this.p; if (!p) return; this.gone(p); p.stdin.end(); const t = setTimeout(() => p.kill(), 1000); t.unref(); p.on('exit', () => clearTimeout(t)); }
  // level 0 is full size, each one after that half as wide
  frame(index, level, quality, fresh = 15) {
    const key = `${index}/${level}/${quality}`, now = Date.now(), had = this.shots.get(key); if (had && now - had.at < fresh) return had.p;
    clearTimeout(this.sleep); this.sleep = setTimeout(() => this.stop(), this.idle); this.sleep.unref?.(); if (!this.p) this.start();
    const p = new Promise((ok, no) => { const proc = this.p, t = setTimeout(() => { this.log('the screen picture got stuck'); this.gone(proc); proc.kill(); }, SLOW); this.waiting.push({ ok, no, t }); proc.stdin.write(`${index} ${level} ${quality}\n`); });
    p.catch(() => {}); this.shots.clear(); this.shots.set(key, { at: now, p }); return p;
  }
}
