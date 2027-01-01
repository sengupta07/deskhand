// Files Between this device and the computer. The phone only ever sees the user's own folders, and names files by a
// made-up id from a list it was shown, never by a path.
import { createReadStream, createWriteStream } from 'node:fs';
import { readdir, stat, lstat, realpath, mkdir, rename, rm, statfs, open } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
const SKIP = /^(\.|~\$|desktop\.ini$|thumbs\.db$|ntuser)|\.(part|crdownload|tmp)$/i;
const inside = (dir, p) => { const r = path.relative(dir, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
export const safeName = n => {
  n = String(n).normalize('NFC').split(/[\\/]/).pop().replace(/[<>:"|?*\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g, '_').replace(/[. ]+$/, '').trim();
  const ext = path.extname(n).slice(0, 20); n = path.basename(n, path.extname(n)).slice(0, 140) + ext;
  return !n || /^\.*$/.test(n) ? 'file' : /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(n) ? '_' + n : n;
};

export class Share {
  constructor({ folders, spare = 1e9 }) { this.folders = folders; this.spare = spare; this.ids = new Map(); this.names = new Map(); }
  async roots() { return this.known ??= await this.folders(); }
  id(p) { let i = this.names.get(p); if (!i) { i = randomBytes(12).toString('base64url'); this.ids.set(i, p); this.names.set(p, i); if (this.ids.size > 20000) { const [k, v] = this.ids.entries().next().value; this.ids.delete(k); this.names.delete(v); } } return i; }
  async real(id) { // checked again every time: still there, and still inside one of the folders
    const p = this.ids.get(id); if (!p) throw new Error('That list is out of date. Go back and open the folder again.');
    const r = await realpath(p).catch(() => { throw new Error('That isn’t there any more.'); });
    for (const f of await this.roots()) if (inside(await realpath(f.path).catch(() => '\0'), r)) return r;
    throw new Error('That is outside the shared folders.');
  }
  async list(id) {
    if (!id) return { name: '', items: (await this.roots()).map(f => ({ id: this.id(f.path), name: f.name, folder: true })) };
    const dir = await this.real(id), all = (await readdir(dir, { withFileTypes: true })).filter(e => !SKIP.test(e.name) && (e.isFile() || e.isDirectory()));
    const items = (await Promise.all(all.map(async e => { const p = path.join(dir, e.name); try { const s = await stat(p); return { id: p, name: e.name, folder: e.isDirectory(), size: s.size, at: s.mtimeMs }; } catch { return null; } }))).filter(Boolean);
    items.sort((a, b) => b.at - a.at); const show = items.slice(0, 300).map(x => ({ ...x, id: this.id(x.id) }));
    return { name: path.basename(dir), items: show, more: items.length - show.length };
  }
  async send(id, req, res) { // laptop to phone, and it can pick up where it stopped
    const p = await this.real(id), s = await stat(p); if (!s.isFile()) throw new Error('That is a folder.');
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? ''); let from = 0, to = s.size - 1, code = 200;
    if (m) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); if (from > to) { res.writeHead(416, { 'content-range': `bytes */${s.size}` }); return res.end(); } code = 206; }
    const h = await open(p); // fails before anything is sent if the file is in use
    res.writeHead(code, { 'content-type': 'application/octet-stream', 'content-length': to - from + 1, 'accept-ranges': 'bytes', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox',
      'content-disposition': `attachment; filename="${path.basename(p).replace(/[^\x20-\x7e]|["\\%]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(path.basename(p)).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16))}`, ...(m && { 'content-range': `bytes ${from}-${to}/${s.size}` }) });
    if (!s.size) { await h.close(); return res.end(); }
    await pipeline(h.createReadStream({ start: from, end: to }), res).catch(() => {});
  }
  async inbox() { const d = (await this.roots()).find(f => f.name === 'Downloads') ?? (await this.roots())[0]; const dir = path.join(d.path, 'From phone'); await mkdir(dir, { recursive: true }); return dir; }
  async receive(name, req) { // phone to computer: never replaces a file, and half a file is never left behind
    const dir = await this.inbox(), size = Number(req.headers['content-length']), { bavail, bsize } = await statfs(dir);
    if (size + this.spare > bavail * bsize) throw new Error('The computer doesn’t have enough free space for that.');
    const n = safeName(name), tmp = path.join(dir, randomBytes(8).toString('hex') + '.part'), ext = path.extname(n), base = path.basename(n, ext);
    try {
      await pipeline(req, createWriteStream(tmp, { flags: 'wx' })); if (Number.isFinite(size) && (await stat(tmp)).size !== size) throw new Error('It didn’t arrive complete.');
      for (let i = 1; ; i++) { const to = path.join(dir, i === 1 ? n : `${base} (${i})${ext}`); if (await lstat(to).then(() => true, () => false)) continue; await rename(tmp, to); return path.basename(to); }
    } catch (e) { await rm(tmp, { force: true }); throw e; }
  }
}
