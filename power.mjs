// Turning off (by hibernating: fully powered down, open apps come back), restarting and sleeping. A recording is always saved first.
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';

const shutdown = (...a) => () => new Promise((ok, no) => execFile(`${process.env.SystemRoot}\\System32\\shutdown.exe`, a, { windowsHide: true },
  (e, out, err) => e ? no(new Error((err || out || e.message).trim())) : ok()));
export const hibernate = shutdown('/h'), shutDown = shutdown('/s', '/t', '0');
const NOT = { off: 'Not turned off', restart: 'Not restarted', sleep: 'Not put to sleep' };

export class Power extends EventEmitter {
  constructor({ obs, off = shutdown('/h'), restart = shutdown('/r', '/t', '0'), sleep, log = () => {}, wait = 1500, clear = 15000 }) { super(); Object.assign(this, { obs, how: { off, restart, sleep }, log, wait, clear }); this.state = ''; }
  set(s) { this.state = s; this.emit('state'); }
  turnOff() { return this.go('off'); }
  // The short wait lets the phone hear the answer before the Wi-Fi goes. Restarting never forces apps shut, so unsaved work can still hold it up.
  async go(kind) {
    if (this.state && this.state !== 'failed') throw new Error('Already on its way.');
    this.set(kind);
    try { if (this.obs.state().recording) await this.obs.stopRecording(); }
    catch (e) { this.set(''); throw new Error(`${NOT[kind]}, because the recording could not be saved. ` + e.message); }
    this.log('power: ' + kind);
    setTimeout(async () => {
      try { await this.how[kind](); setTimeout(() => { if (this.state === kind) this.set(''); }, this.clear); }
      catch (e) { this.log(`could not ${kind}: ` + e.message); this.set('failed'); setTimeout(() => { if (this.state === 'failed') this.set(''); }, this.clear); }
    }, this.wait);
  }
}
