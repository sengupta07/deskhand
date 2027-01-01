// One-time PIN pairing. Phones keep a random key; only its hash is stored here.
import { randomInt, randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync, renameSync, mkdirSync } from 'node:fs';
import path from 'node:path';
const hash = t => createHash('sha256').update(t).digest('hex');
const same = (a, b) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export class Auth {
  constructor(file, now = Date.now) {
    this.file = file; this.now = now; this.pin = null; this.lockedUntil = 0; this.openUntil = 0;
    try { this.phones = JSON.parse(readFileSync(file, 'utf8')); } catch { this.phones = []; }
  }
  save() {
    mkdirSync(path.dirname(this.file), { recursive: true });
    writeFileSync(this.file + '.tmp', JSON.stringify(this.phones, null, 1)); renameSync(this.file + '.tmp', this.file);
  }
  // Pairing is closed while a phone is paired. The computer's own pairing page opens it for ten minutes, with the owner's PIN.
  door() { return !this.phones.length || this.now() < this.openUntil; }
  openDoor() { this.openUntil = this.now() + 10 * 60e3; }
  welcome() { return this.door() && !!this.pin && this.now() <= this.pin.until; } // someone is being paired right now
  currentPin() {
    if (!this.door()) return null;
    if (this.now() < this.lockedUntil) return null;
    if (!this.pin || this.now() > this.pin.until) this.pin = { code: String(randomInt(1e6)).padStart(6, '0'), until: this.now() + 10 * 60e3, wrong: 0 };
    return this.pin.code;
  }
  pair(code, name, more = {}) { // more: { secure } when it was paired over the encrypted link, { byIp } when by number and not by name
    if (!this.door()) return { error: 'Pairing is closed. Open it on the computer first.' };
    if (this.now() < this.lockedUntil) return { error: 'Too many wrong PINs. Wait a minute, then use the new PIN on the computer.' };
    if (!this.pin || this.now() > this.pin.until) return { error: 'That PIN has expired. Open the pairing page on the computer for a new one.' };
    if (!same(String(code), this.pin.code)) {
      if (++this.pin.wrong >= 5) { this.pin = null; this.lockedUntil = this.now() + 60e3; }
      return { error: 'Wrong PIN. Check the number on the computer.' };
    }
    this.pin = null;
    const token = randomBytes(32).toString('base64url');
    this.openUntil = 0; this.phones = [{ id: randomBytes(6).toString('hex'), name: String(name || 'Device').slice(0, 40), hash: hash(token), added: new Date(this.now()).toISOString(), ...more }]; // only ever one: a new phone takes the place of the old one
    this.save(); return { token };
  }
  check(token) { if (!token) return null; const h = hash(token); return this.phones.find(p => same(p.hash, h)) ?? null; }
  remove(id) { this.phones = this.phones.filter(p => p.id !== id); this.save(); }
}
