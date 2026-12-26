// The words of every protocol page and of its example messages (scripts/maik-page-cases.txt), so MaiK can also choose a page by exact words: the meaning search
// alone read "cord felt in vagina" as preterm labour. No model needed. Re-run after editing a page or the messages: node scripts/build-maik-page-words.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const at = (f) => new URL("../" + f, import.meta.url), json = (f) => JSON.parse(readFileSync(at(f), "utf8"));
export function build() {
  globalThis.window = globalThis.window || globalThis; createRequire(import.meta.url)("../kb/ai/maik-page.js"); const terms = globalThis.SMD_MAIK_PAGE.terms;
  const idx = json("kb/clinical-protocols/index.json"), ids = (Array.isArray(idx) ? idx : idx.protocols).map((p) => p.id), docs = ids.map(() => ({}));
  const add = (o, t, w) => terms(t).forEach((x) => { o[x] = (o[x] || 0) + w; });
  ids.forEach((id, i) => {
    const d = json("kb/clinical-protocols/" + id + ".json"), o = docs[i]; add(o, d.title, 4); (d.aliases || []).forEach((a) => add(o, a, 3)); add(o, d.summary, 2);
    (d.sections || []).forEach((s) => (s.items || []).forEach((t) => add(o, t, s.kind === "recognise" ? 2 : 0.5)));
  });
  for (const l of readFileSync(at("scripts/maik-page-cases.txt"), "utf8").split("\n")) {
    if (!l || l[0] === "#") continue; const k = l.indexOf("|"), id = l.slice(0, k);
    ids.forEach((x, i) => { if (x === id || x.replace(/-(?:india|international)$/, "") === id) add(docs[i], l.slice(k + 1), 1); });
  }
  const df = {}, len = docs.map((o) => { let n = 0; for (const x in o) { df[x] = (df[x] || 0) + 1; n += o[x]; } return n; }), mean = len.reduce((a, b) => a + b, 0) / len.length, words = {};
  // BM25 (k 1.2, b 0.6), worked out here so the phone only adds up whole numbers.
  docs.forEach((o, i) => { for (const x in o) {
    const w = Math.round(20 * Math.log(1 + (ids.length - df[x] + 0.5) / (df[x] + 0.5)) * (o[x] * 2.2) / (o[x] + 1.2 * (0.4 + 0.6 * len[i] / mean)));
    if (w > 0) (words[x] = words[x] || []).push(i, w);
  } });
  return { ids, words: Object.fromEntries(Object.keys(words).sort().map((x) => [x, words[x]])) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) { const s = JSON.stringify(build()); writeFileSync(at("kb/ai/maik-page-words.json"), s + "\n"); console.log(s.length, "characters"); }
