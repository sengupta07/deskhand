// A PIN of the user's own in front of everything that could read files, type, or close apps.
// A paired phone alone is not enough for those. Forgotten PINs are cleared on the computer's pairing page.
import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, rmSync } from 'node:fs';
const KEEP = 10 * 60e3, mix = (pin, salt) => scryptSync(pin, Buffer.from(salt, 'hex'), 32);

export class Lock {
  constructor(file, now = Date.now) { this.file = file; this.now = now; this.open = new Map(); this.wrong = 0; this.rounds = 0; this.until = 0; try { this.pin = JSON.parse(readFileSync(file, 'utf8')); } catch { this.pin = null; } }
  has() { return !!this.pin; }
  isOpen(phone) { return !!this.pin && (this.open.get(phone) ?? 0) > this.now(); }
  use(phone) { if (!this.isOpen(phone)) return false; this.open.set(phone, this.now() + KEEP); return true; } // stays open while it is being used
  close(phone) { this.open.delete(phone); }
  choose(phone, pin) {
    if (this.pin && !this.isOpen(phone)) throw new Error('Enter the PIN you have now first.');
    if (!/^\d{4}$/.test(pin)) throw new Error('The PIN needs 4 digits.');
    const salt = randomBytes(16).toString('hex'); this.pin = { salt, hash: mix(pin, salt).toString('hex') };
    writeFileSync(this.file + '.tmp', JSON.stringify(this.pin)); renameSync(this.file + '.tmp', this.file); this.open.clear(); this.open.set(phone, this.now() + KEEP);
  }
  unlock(phone, pin) {
    if (!this.pin) throw new Error('Choose a PIN first.');
    const left = this.until - this.now(); if (left > 0) throw new Error(`Too many wrong PINs. Try again in ${left > 90e3 ? Math.ceil(left / 60e3) + ' minutes' : 'a minute'}.`);
    if (!/^\d{4}$/.test(pin) || !timingSafeEqual(mix(pin, this.pin.salt), Buffer.from(this.pin.hash, 'hex'))) {
      if (++this.wrong >= 5) { this.wrong = 0; this.until = this.now() + Math.min(60, 2 ** this.rounds++) * 60e3; } // the wait doubles each time
      throw new Error('Wrong PIN.');
    }
    this.wrong = this.rounds = 0; this.open.set(phone, this.now() + KEEP);
  }
  forget() { this.pin = null; this.open.clear(); this.wrong = this.rounds = this.until = 0; rmSync(this.file, { force: true }); }
}
