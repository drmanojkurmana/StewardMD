/* test/ui-audit-annotate.mjs - turns a run-app-ui-audit.mjs report into short CI notes (one per screen,
 * grouped), so the findings can be read on the pull request without downloading anything.
 * Usage: node test/ui-audit-annotate.mjs /tmp/ui-audit-phone-light.json [start=0] [count=10]
 * GitHub keeps about 10 notes per step and 50 per job, so the workflow calls it once per 10. */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
const START = Number(process.argv[3] || 0);
const COUNT = Number(process.argv[4] || 10);
const rep = JSON.parse(readFileSync(file, 'utf8'));
const tag = `${rep.size}-${rep.theme}`;
const ORDER = ['errors', 'crash', 'stuck', 'overflow', 'clipped', 'covered', 'ghost', 'credit', 'gemini', 'emdash', 'brokenimg', 'contrast', 'truncated', 'tiny'];
const lines = [];
if (rep.fatal) lines.push(`FATAL ${rep.fatal}`);
if (!rep.loaded) lines.push('app did not load');
if (rep.bootErrors?.length) lines.push(`boot errors (${rep.bootErrors.length}): ${rep.bootErrors.slice(0, 6).join(' | ')}`);
for (const s of rep.screens || []) {
  const by = {};
  for (const i of s.issues || []) (by[i.k] ||= []).push(i.s);
  if (s.errors?.length) by.errors = s.errors;
  if (s.crash) by.crash = [s.crash];
  const parts = [];
  for (const k of ORDER) {
    if (!by[k]) continue;
    const lim = k === 'contrast' || k === 'tiny' || k === 'truncated' ? 3 : 6;
    parts.push(`${k}(${by[k].length}): ${[...new Set(by[k])].slice(0, lim).join(' || ')}`);
  }
  const head = `[${s.act}] root=${s.root || '-'}${s.noScreen ? ' NO-SCREEN' : ''}${s.skipped ? ' skipped ' + s.skipped : ''}`;
  lines.push(parts.length ? head + '\n' + parts.join('\n') : head + ' clean');
}
/* Pack lines into at most MAX notes of about 3500 characters. */
const notes = [];
let cur = '';
for (const l of lines) {
  const clipped = l.length > 3400 ? l.slice(0, 3400) + ' ...' : l;
  if ((cur + '\n\n' + clipped).length > 3500 && cur) { notes.push(cur); cur = clipped; } else cur = cur ? cur + '\n\n' + clipped : clipped;
}
if (cur) notes.push(cur);
const esc = (s) => s.replace(/%/g, '%25').replace(/\r/g, '').replace(/\n/g, '%0A');
notes.slice(START, START + COUNT).forEach((n, i) => console.log(`::notice title=UI audit ${tag} ${START + i + 1}/${notes.length}::${esc(n)}`));
