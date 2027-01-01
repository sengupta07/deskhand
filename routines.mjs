// Routines: a few steps that run one after another from a single tap.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const nap = ms => new Promise(r => setTimeout(r, ms)), MOST = 12;

export class Routines {
  constructor({ file, steps, changed = () => {}, log = () => {}, second = 1000 }) { Object.assign(this, { file, steps, changed, log, second }); this.now = null; try { this.all = JSON.parse(readFileSync(file, 'utf8')); } catch { this.all = []; } }
  list() { return this.all; }
  keep() { writeFileSync(this.file + '.tmp', JSON.stringify(this.all)); renameSync(this.file + '.tmp', this.file); }
  async save({ key, name, steps }) {
    name = String(name ?? '').trim().slice(0, 30); if (!name) throw new Error('Give it a name first.');
    if (!Array.isArray(steps) || !steps.length) throw new Error('Add at least one step.'); if (steps.length > MOST) throw new Error(`A routine can have up to ${MOST} steps.`);
    const clean = []; for (const s of steps) { const kind = s && Object.hasOwn(this.steps, s.do) && this.steps[s.do]; if (!kind) throw new Error('One of those steps isn’t known.'); clean.push({ do: s.do, ...await kind.check?.(s) }); }
    const old = this.all.find(r => r.key === key); if (old) Object.assign(old, { name, steps: clean }); else { if (this.all.length >= 20) throw new Error('That’s a lot of routines. Remove one first.'); this.all.push({ key: randomBytes(6).toString('hex'), name, steps: clean }); }
    this.keep(); return this.all;
  }
  remove(key) { this.all = this.all.filter(r => r.key !== key); this.keep(); return this.all; }
  async run(key) {
    const r = this.all.find(x => x.key === key); if (!r) throw new Error('That routine was removed.'); if (this.now) throw new Error(`${this.now.name} is still running.`);
    const steps = structuredClone(r.steps); this.now = { key, name: r.name, at: 0, of: steps.length }; this.log('routine started');
    try {
      for (const [i, s] of steps.entries()) { this.now.at = i + 1; this.now.what = this.steps[s.do].say(s); this.changed(); try { await (s.do === 'wait' ? nap(s.seconds * this.second) : this.steps[s.do].run(s)); } catch (e) { throw new Error(`Stopped at “${this.now.what}”. ${e.message}`); } }
      return { ok: true };
    } finally { this.now = null; this.changed(); }
  }
}
