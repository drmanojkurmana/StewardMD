/* Which of the app's teaching videos does YouTube still serve, and may they be shown inside other sites? (oEmbed: 200 yes, 401 embedding off, 403/404 private or gone) */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'; import { join } from 'node:path';
export default async ({ OUT }) => {
  const APP = process.env.APP, ids = [...readFileSync(join(APP, '_site/yt.html'), 'utf8').matchAll(/^\s*"([A-Za-z0-9_-]{11})": 1/gm)].map((m) => m[1]);
  const out = {}; let i = 0;
  const one = async (id) => { for (let t = 0; t < 4; t++) { try { const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id)); if (r.status === 429 || r.status >= 500) { await new Promise((s) => setTimeout(s, 4000 * (t + 1))); continue; } out[id] = r.status; if (r.status !== 200) out[id] += ' ' + (await r.text()).slice(0, 60); return; } catch (e) { out[id] = 'x ' + e.message; await new Promise((s) => setTimeout(s, 2000)); } } };
  await Promise.all([...Array(8)].map(async () => { while (i < ids.length) await one(ids[i++]); }));
  mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, 'yt.json'), JSON.stringify(out, null, 0)); const c = {}; Object.values(out).forEach((v) => { c[v] = (c[v] || 0) + 1; }); console.log(JSON.stringify(c)); writeFileSync(join(OUT, 'log.txt'), JSON.stringify(c));
};
