import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const read = f => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
test('the page scripts share one space, so no name is used twice', () => { const files = [...read('index.html').matchAll(/<script src="\/([\w.]+)"/g)].map(m => m[1]); assert.deepEqual(files, ['app.js', 'tabs.js', 'extras.js']); assert.doesNotThrow(() => new vm.Script(files.map(read).join('\n;\n'))); });
test('everything the scripts look up by id is in the page', () => { const html = read('index.html'), js = ['app.js', 'tabs.js', 'extras.js'].map(read).join('\n'); const ids = [...new Set([...js.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]))]; assert.deepEqual(ids.filter(i => !html.includes(`id="${i}"`)), []); });

test('the page never asks for an unencrypted address when it is open encrypted', async () => { const { readFileSync } = await import('node:fs'); for (const f of ['app.js', 'tabs.js', 'extras.js']) { const s = readFileSync(new URL('../public/' + f, import.meta.url), 'utf8'); assert.ok(!/new WebSocket\(['"`]ws:/.test(s), f); for (const l of s.split('\n')) if (/http:\/\/\$\{/.test(l)) assert.match(s, /location\.protocol === 'http:'/, f); } });
