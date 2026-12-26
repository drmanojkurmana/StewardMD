// Opens the built page in a headless browser. NODE_DIR holds playwright-core and @sparticuz/chromium (or set CHROME to a browser).
import { createRequire } from 'node:module'; import { join, dirname } from 'node:path'; import { fileURLToPath } from 'node:url'; import { createServer } from 'node:http'; import { readFile } from 'node:fs/promises';
const req = createRequire(join(process.env.NODE_DIR || process.cwd(), 'x.js')), root = join(dirname(fileURLToPath(import.meta.url)), '../../../..');
const TYPE = { html: 'text/html', webp: 'image/webp', js: 'text/javascript', css: 'text/css', json: 'application/json', woff2: 'font/woff2', svg: 'image/svg+xml', png: 'image/png' };
export async function start() {
  const { chromium } = req('playwright-core'); let exe = process.env.CHROME, args = [];
  if (!exe) { const c = req('@sparticuz/chromium').default || req('@sparticuz/chromium'); exe = await c.executablePath(); args = c.args.filter(a => !/gl|gpu|swift/i.test(a)); }
  const s = createServer(async (q, r) => { try { const p = decodeURIComponent(q.url.split('?')[0]), b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': TYPE[p.split('.').pop()] || 'application/octet-stream' }); r.end(b); } catch (e) { r.writeHead(404); r.end(); } }); await new Promise(o => s.listen(0, '127.0.0.1', o));
  const b = await chromium.launch({ executablePath: exe, headless: true, args: [...args, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), base = `http://127.0.0.1:${s.address().port}/`;
  return { b, base, root, page: base + 'onboard-3d.html', stop: async () => { await b.close(); s.close(); } };
}
