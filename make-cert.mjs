// Makes the certificate that encrypts the link to the phone. Every computer makes its own, the first time it starts.
// It is only good for this computer's own name and addresses. The key that signed it is never written down and is gone at once,
// so nothing else can ever be signed with it.   New one: node make-cert.mjs --new
import { generateKeyPairSync, createHash, randomBytes, sign } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, renameSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Just enough DER to write two certificates.
const der = (tag, ...parts) => { const b = Buffer.concat(parts), n = b.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), b]); };
const seq = (...p) => der(0x30, ...p), set = (...p) => der(0x31, ...p), int = b => der(2, b[0] & 128 ? Buffer.concat([Buffer.from([0]), b]) : b), yes = der(1, Buffer.from([255]));
const oid = s => { const [a, b, ...r] = s.split('.').map(Number); return der(6, Buffer.from([a * 40 + b, ...r.flatMap(n => { const o = [n & 127]; while (n >>= 7) o.unshift(n & 127 | 128); return o; })])); };
const date = d => der(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z')), named = cn => seq(set(seq(oid('2.5.4.3'), der(0x0c, Buffer.from(cn)))));
const ext = (id, must, value) => seq(oid(id), ...(must ? [yes] : []), der(4, value)), ALG = seq(oid('1.2.840.10045.4.3.2'));
const pem = (b, what) => `-----BEGIN ${what}-----\n${b.toString('base64').replace(/(.{64})(?=.)/g, '$1\n')}\n-----END ${what}-----\n`;
function certificate({ issuer, subject, key, signer, from, to, exts }) {
  const serial = randomBytes(16); serial[0] = serial[0] & 127 | 1;
  const tbs = seq(der(0xa0, int(Buffer.from([2]))), int(serial), ALG, named(issuer), seq(date(from), date(to)), named(subject), key.publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, seq(...exts)));
  return seq(tbs, ALG, der(3, Buffer.from([0]), sign('sha256', tbs, signer.privateKey)));
}
export function makeCert(dir, { host = os.hostname().toLowerCase(), ip, ips = ip ? [ip] : [], days = 820 } = {}) { // 820: iPhones refuse longer ones
  dir = path.resolve(dir); mkdirSync(path.dirname(dir), { recursive: true });
  const name = `${host}.local`, four = a => Buffer.from(a.split('.').map(Number)), dns = der(0x82, Buffer.from(name)), pair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' }), id = k => createHash('sha1').update(k.publicKey.export({ type: 'spki', format: 'der' }).subarray(-65)).digest();
  const top = pair(), key = pair(), from = new Date(Date.now() - 864e5), to = new Date(Date.now() + days * 864e5), issuer = `Deskhand on ${host}`;
  const only = seq(der(0xa0, seq(dns), ...ips.map(a => seq(der(0x87, four(a), Buffer.alloc(4, 255))))));
  const ca = certificate({ issuer, subject: issuer, key: top, signer: top, from, to, exts: [ext('2.5.29.19', true, seq(yes, int(Buffer.from([0])))), ext('2.5.29.15', true, Buffer.from([3, 2, 2, 4])), ext('2.5.29.14', false, der(4, id(top))), ext('2.5.29.30', true, only)] });
  const cert = certificate({ issuer, subject: name, key, signer: top, from, to, exts: [ext('2.5.29.19', true, seq()), ext('2.5.29.15', true, Buffer.from([3, 2, 7, 128])), ext('2.5.29.37', false, seq(oid('1.3.6.1.5.5.7.3.1'))), ext('2.5.29.14', false, der(4, id(key))), ext('2.5.29.35', false, seq(der(0x80, id(top)))), ext('2.5.29.17', false, seq(dns, ...ips.map(a => der(0x87, four(a)))))] });
  const t = mkdtempSync(path.join(path.dirname(dir), 'tls-'));
  try { writeFileSync(path.join(t, 'ca.crt'), pem(ca, 'CERTIFICATE')); writeFileSync(path.join(t, 'cert.crt'), pem(cert, 'CERTIFICATE')); writeFileSync(path.join(t, 'key.pem'), key.privateKey.export({ type: 'pkcs8', format: 'pem' })); rmSync(dir, { recursive: true, force: true }); renameSync(t, dir); }
  catch (e) { rmSync(t, { recursive: true, force: true }); throw e; }
}
export function readCert(dir) { try { return { key: readFileSync(path.join(dir, 'key.pem')), cert: readFileSync(path.join(dir, 'cert.crt')), ca: readFileSync(path.join(dir, 'ca.crt')) }; } catch { return null; } }
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'data', 'tls'); if (!process.argv.includes('--new') && existsSync(dir)) { console.log('There is one already. To replace it, and pair the phone again: node make-cert.mjs --new'); process.exit(1); }
  const { mainAddress } = await import('./server.mjs'); makeCert(dir, { ips: [mainAddress()].filter(Boolean) }); console.log('made');
}
