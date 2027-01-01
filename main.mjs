import path from 'node:path';
import { appendFileSync, mkdirSync, statSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Obs, findObs } from './obs.mjs';
import { Auth } from './auth.mjs';
import { Power, hibernate, shutDown } from './power.mjs';
import { Laptop } from './laptop.mjs';
import { Lock } from './lock.mjs';
import { Share } from './share.mjs';
import { Later } from './later.mjs';
import { Screens } from './screens.mjs';
import { spawn } from 'node:child_process';
import { Away } from './away.mjs';
import { readCert, makeCert } from './make-cert.mjs';
import { createApp, mainAddress } from './server.mjs';

const PORT = Number(process.env.OBS_REMOTE_PORT || 8765);
const here = path.dirname(fileURLToPath(import.meta.url)), data = path.join(here, 'data');
mkdirSync(data, { recursive: true });
const logFile = path.join(data, 'helper.log');
const log = m => { try { try { if (statSync(logFile).size > 500e3) renameSync(logFile, logFile + '.old'); } catch {} appendFileSync(logFile, `${new Date().toISOString()} ${m}\n`); } catch {} };
process.on('uncaughtException', e => { log('crash: ' + e.stack); process.exit(1); });

const obs = new Obs({
  configPath: path.join(process.env.APPDATA, 'obs-studio/plugin_config/obs-websocket/config.json'),
  exePath: findObs(), formatsPath: path.join(data, 'cameras.json'), wishPath: path.join(data, 'replay.json'), log });
const laptop = new Laptop({ exe: path.join(here, 'laptop', 'laptop.exe'), notes: path.join(data, 'brightness.txt'), log });
const power = new Power({ obs, off: () => laptop.keeps === false ? shutDown() : hibernate(), sleep: () => laptop.call('sleep'), log }), later = new Later({ laptop, power, log });
const certs = path.join(data, 'tls'), renew = ips => { makeCert(certs, { ips }); log('new certificate'); return readCert(certs); };
let asked = 0; const guide = () => { if (Date.now() - asked < 4000) return; asked = Date.now(); spawn('cmd.exe', ['/c', 'start "Deskhand" powershell.exe -NoProfile -ExecutionPolicy Bypass -File setup.ps1 -Away'], { cwd: here, windowsHide: true, windowsVerbatimArguments: true, stdio: 'ignore' }).on('error', e => log(e.message)); };
const server = createApp({ obs, power, auth: new Auth(path.join(data, 'phones.json')), port: PORT, log, laptop, later, lock: new Lock(path.join(data, 'pin.json')),
  share: new Share({ folders: () => laptop.call('folders') }), favourites: path.join(data, 'favourites.json'), routines: path.join(data, 'routines.json'),
  screens: new Screens({ exe: laptop.exe, log }), away: new Away({ file: path.join(data, 'away.json'), log }), renew, guide, tls: readCert(certs) ?? renew([mainAddress()].filter(Boolean)) });
server.on('error', e => { log(e.code === 'EADDRINUSE' ? 'already running' : 'server: ' + e.message); process.exit(e.code === 'EADDRINUSE' ? 0 : 1); });
server.listen(PORT, '0.0.0.0', () => { log('helper started'); obs.start(); laptop.start();
  laptop.call('power').then(p => { laptop.keeps = p.hibernate; if (!p.hibernate) log('no hibernate here, so turning off shuts down'); }).catch(() => {}); });
