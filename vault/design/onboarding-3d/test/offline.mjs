// The page must need nothing from the internet: every address it asks for is its own, and every picture it names exists.
// NODE_DIR=<dir with playwright-core> node test/offline.mjs
import { start } from './open.mjs'; import { readdirSync, readFileSync, statSync } from 'node:fs'; import { join } from 'node:path';
const { b, page, root, stop } = await start(), out = [], bad = [], errs = [], ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
await ctx.route('**/*', r => { const u = r.request().url(); if (/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(u)) return r.continue(); out.push(u); r.abort(); });
const p = await ctx.newPage(); p.on('response', r => { if (r.status() >= 400) bad.push(r.url()); }); p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => bad.push('failed ' + r.url()));
await p.goto(page + '?manual'); await p.waitForTimeout(4000);
const names = await p.evaluate(() => performance.getEntriesByType('resource').map(r => r.name.split('/').pop()));
const dir = join(root, 'onboard-3d'), files = readdirSync(dir).filter(f => f.endsWith('.webp')), html = readFileSync(join(root, 'onboard-3d.html'), 'utf8'), links = [...new Set(html.match(/https?:\/\/[^\s"'<>)]+/g) || [])];
console.log('asked of the internet:', out.length, out.slice(0, 5)); console.log('missing files:', bad.length, bad.slice(0, 5)); console.log('page errors:', errs.length, errs.slice(0, 3)); console.log('own files asked so far:', names.length);
console.log('pictures packed:', files.length, (files.reduce((s, f) => s + statSync(join(dir, f)).size, 0) / 1e6).toFixed(1) + ' MB'); console.log('web addresses written in the page:', links);
await stop(); process.exit(out.length || bad.length || errs.length ? 1 : 0);
