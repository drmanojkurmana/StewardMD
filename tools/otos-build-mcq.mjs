#!/usr/bin/env node
// Otós question bank builder. Dev-only, never shipped.
//
// Builds otos/decks/mcq/index.json + otos/decks/mcq/<topic>.json + search.json from MedMCQA, subject "ENT".
// Same pipeline as tools/tokos-build-mcq.mjs (which drives the Tokós deck directly and the Narkē deck with
// --host narke): keep subject -> strip HTML and whitespace -> repair the dataset's dropped "rt" letters ->
// drop broken/no-key/figure-dependent items -> exact + same-key de-duplicate -> map to the Otós topics ->
// difficulty -> doubtful-key flags. The stateless helpers are imported from that file; only the taxonomy,
// the subject filter and the output paths live here, so the shared tools stay untouched.
//
// SOURCE (pinned, see SOURCE in tools/tokos-build-mcq.mjs)
//   Hugging Face openlifescienceai/medmcqa @ 91c6572c454088bf71b679ad90aa8dffcd0d5868 (files data/train + data/validation,
//   the test split has no answers and is not used). Licence: MIT, repo medmcqa/medmcqa LICENSE.md.
//
// GET THE DATA (one time; python + pyarrow only used to fetch, output is JSON lines with the original schema, cop 0-3):
//   SHA=91c6572c454088bf71b679ad90aa8dffcd0d5868; D=<dir>; mkdir -p $D && cd $D
//   for f in train validation; do curl -sL -o $f.parquet https://huggingface.co/datasets/openlifescienceai/medmcqa/resolve/$SHA/data/$f-00000-of-00001.parquet; done
//   python3 -c "import pyarrow.parquet as pq,json;[open(f+'.jsonl','w').writelines(json.dumps(r,ensure_ascii=False)+'\n' for r in pq.read_table(f+'.parquet').to_pylist() if r['subject_name']=='ENT') for f in ('train','validation')]"
//
// RUN
//   MEDMCQA_DIR=$D node tools/otos-build-mcq.mjs
//   (also accepts the official train.json/dev.json line files, whose cop is 1-4: set MEDMCQA_COP_BASE=1)
//
// Deterministic, no network.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  SOURCE, FLAG_LEGEND, cleanText, normKey, buildRepair, cleanExplanation, difficulty, IMAGE_REF, expFlags,
} from "./tokos-build-mcq.mjs";
import { writeSearch } from "./tokos-build-mcq-search.mjs";
import { OTOS } from "./otos-mcq-taxonomy.mjs";

export { FLAG_LEGEND };
export const SUBTOPICS = OTOS.subtopics;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
export const OUT_DIR = path.join(ROOT, OTOS.outSub, "decks", "mcq");
const SUBJECT = OTOS.subject;
const SUB_IDS = SUBTOPICS.map((s) => s.id);
const TOPIC_TABLE = OTOS.topicTable;

const compileKw = (kw) => Object.fromEntries(Object.entries(kw).map(([id, k]) => [id, {
  strong: k.strong.map((s) => new RegExp(s, "i")),
  weak: k.weak.map((s) => new RegExp(s, "i")),
}]));
const KWRE = compileKw(OTOS.keywords);

// Subtopic mapping, same scoring model as tools/tokos-build-mcq.mjs keywordTopic (no side bonus here).
export function tableTopic(topicName) {
  const t = String(topicName || "").toLowerCase().trim();
  if (!t) return null;
  for (const [id, re] of TOPIC_TABLE) if (re.test(t)) return id;
  return null;
}
export function keywordTopic({ q, key, exp, topic }) {
  let best = null, bestScore = 0;
  for (const id of SUB_IDS) {
    const kw = KWRE[id];
    if (!kw) continue; // `general` is the fallback only
    let s = 0;
    for (const [list, mult] of [[kw.strong, 2], [kw.weak, 0.5]]) {
      let e = 0;
      for (const re of list) {
        if (re.test(q)) s += 3 * mult;
        if (re.test(key)) s += 2 * mult;
        if (re.test(exp)) e++;
        if (topic && re.test(topic)) s += 2 * mult;
      }
      s += Math.min(e, 3) * mult; // explanations are long: cap so they cannot outvote the stem
    }
    if (s > bestScore) { best = id; bestScore = s; }
  }
  if (best) return { id: best, fallback: false };
  return { id: OTOS.fallback, fallback: true };
}

function readRows(dir) {
  const base = process.env.MEDMCQA_COP_BASE === "1" ? 1 : 0;
  const files = fs.existsSync(path.join(dir, "train.jsonl")) ? ["train.jsonl", "validation.jsonl"] : ["train.json", "dev.json"];
  const rows = [];
  for (const fn of files) {
    const p = path.join(dir, fn);
    if (!fs.existsSync(p)) throw new Error(`missing ${p}; see the GET THE DATA block at the top of this script`);
    for (const line of fs.readFileSync(p, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line);
      if (r.subject_name === SUBJECT) rows.push({ ...r, cop: typeof r.cop === "number" ? r.cop - base : -1 });
    }
  }
  return rows;
}

export const debugRows = []; // dev aid: how each item was mapped (table | keyword | fallback), for spot checks
export function build(rows) {
  const st = { read: rows.length };
  // 1) clean strings, collect the corpus for the repair vocabulary
  const pre = rows.map((r) => ({
    id: r.id, cop: r.cop, ct: r.choice_type,
    q: cleanText(r.question), o: [r.opa, r.opb, r.opc, r.opd].map(cleanText), exp: cleanText(r.exp), topic: cleanText(r.topic_name),
  }));
  const rep = buildRepair(pre.flatMap((r) => [r.q, ...r.o, r.exp, r.topic]), { keep: ["ca"] }); // "Ca" is carcinoma here, not a damaged "Cart"
  st.repairWords = rep.fix.size;
  let repaired = 0;
  const fixText = (t) => { const u = rep.apply(t); if (u !== t) repaired++; return u; };
  for (const r of pre) { r.q = fixText(r.q); r.o = r.o.map(fixText); r.exp = fixText(r.exp); r.topic = fixText(r.topic); }
  st.repairedStrings = repaired;

  // 2) drop broken / no-key / figure-dependent items
  const drop = { brokenQuestion: 0, noValidKey: 0, brokenOptions: 0, imageRef: 0 };
  const items = [];
  for (const r of pre) {
    if (!r.q || r.q.length < 10) { drop.brokenQuestion++; continue; }
    if (!(r.cop >= 0 && r.cop <= 3)) { drop.noValidKey++; continue; }
    if (r.o.some((o) => !o || /^[-.\u2013\u2014\s]*$/.test(o)) || new Set(r.o.map(normKey)).size !== 4) { drop.brokenOptions++; continue; }
    if (IMAGE_REF.test(r.q) || IMAGE_REF.test(r.exp)) { drop.imageRef++; continue; }
    const key = r.o[r.cop];
    const flags = expFlags(r.exp, r.o, r.cop);
    items.push({ id: r.id, q: r.q, o: r.o, a: r.cop, key, exp: cleanExplanation(r.exp, key), rawTopic: r.topic, flags: new Set(flags), ct: r.ct });
  }
  st.drop = drop;
  st.afterDrops = items.length;

  // 3) de-duplicate: same normalized stem AND (same option set OR same key text, for non-trivial stems)
  const byStem = new Map();
  for (const it of items) { const k = normKey(it.q); if (!byStem.has(k)) byStem.set(k, []); byStem.get(k).push(it); }
  const kept = [];
  const dup = { removed: 0, keyConflicts: 0, stemConflicts: 0 };
  const optSet = (it) => it.o.map(normKey).sort().join("|");
  const better = (a, b) => (a.flags.size - b.flags.size) || (b.exp.length - a.exp.length) || (a.id < b.id ? -1 : 1);
  for (const [stem, group] of byStem) {
    const clusters = [];
    for (const it of group.sort((a, b) => (a.id < b.id ? -1 : 1))) {
      const c = clusters.find((cl) => optSet(cl[0]) === optSet(it) || (stem.length >= 25 && normKey(cl[0].key) === normKey(it.key)));
      if (c) c.push(it); else clusters.push([it]);
    }
    const reps = [];
    for (const cl of clusters) {
      cl.sort(better);
      const rep = cl[0];
      dup.removed += cl.length - 1;
      if (cl.some((m) => normKey(m.key) !== normKey(rep.key))) { rep.flags.add("dup-key"); dup.keyConflicts++; }
      reps.push(rep);
    }
    if (reps.length > 1) {
      for (const a of reps) for (const b of reps) {
        if (a === b || normKey(a.key) === normKey(b.key)) continue;
        if (b.o.some((o) => normKey(o) === normKey(a.key)) || a.o.some((o) => normKey(o) === normKey(b.key))) { if (!a.flags.has("dup-stem")) { a.flags.add("dup-stem"); dup.stemConflicts++; } }
      }
    }
    kept.push(...reps);
  }
  st.dup = dup;
  st.afterDedupe = kept.length;

  // 4) subtopic + difficulty
  const bySub = Object.fromEntries(SUB_IDS.map((id) => [id, { table: 0, keyword: 0, fallback: 0 }]));
  const out = [];
  for (const it of kept.sort((a, b) => (a.id < b.id ? -1 : 1))) {
    let t = tableTopic(it.rawTopic), how = "table";
    if (!t) { const k = keywordTopic({ q: it.q, key: it.key, exp: it.exp, topic: it.rawTopic }); t = k.id; how = k.fallback ? "fallback" : "keyword"; }
    bySub[t][how]++;
    debugRows.push({ id: it.id, t, how, topic: it.rawTopic });
    const o = { id: it.id, q: it.q, o: it.o, a: it.a, exp: it.exp, t, d: difficulty(it.q) };
    if (it.flags.size) o.flags = [...it.flags].sort();
    out.push(o);
  }
  st.bySubtopic = bySub;
  return { items: out, stats: st };
}

export function summarize(items) {
  const byLevel = { 1: 0, 2: 0, 3: 0 }, byTopic = Object.fromEntries(SUB_IDS.map((id) => [id, 0])), flags = {};
  let withExp = 0, flagged = 0;
  for (const it of items) {
    byLevel[it.d]++; byTopic[it.t]++;
    if (it.exp) withExp++;
    if (it.flags) { flagged++; for (const f of it.flags) flags[f] = (flags[f] || 0) + 1; }
  }
  return { total: items.length, byLevel, byTopic, withExplanation: withExp, flagged, flags };
}

function main() {
  const dir = process.env.MEDMCQA_DIR;
  if (!dir) { console.error("set MEDMCQA_DIR (see the GET THE DATA block at the top of this script)"); process.exit(1); }
  const { items, stats } = build(readRows(dir));
  const sum = summarize(items);
  const modifications = SOURCE.modifications.replace("Gynaecology & Obstetrics", SUBJECT).replace(/Tokós subtopics/, `${OTOS.name} subtopics`);
  const index = {
    id: "mcq", v: 1, ...SOURCE, modifications, subject: SUBJECT,
    counts: { total: sum.total, d1: sum.byLevel[1], d2: sum.byLevel[2], d3: sum.byLevel[3] },
    topics: SUBTOPICS.map(({ id, title, group }) => ({ id, title, group, count: sum.byTopic[id], file: `mcq/${id}.json` })),
    flagLegend: FLAG_LEGEND,
    stats: { ...sum, build: stats },
  };
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });
  let bytes = 0, biggest = 0;
  const write = (name, obj) => { const body = JSON.stringify(obj); bytes += Buffer.byteLength(body); biggest = Math.max(biggest, Buffer.byteLength(body)); fs.writeFileSync(path.join(OUT_DIR, name), body); };
  write("index.json", index);
  for (const id of SUB_IDS) write(`${id}.json`, { topic: id, items: items.filter((it) => it.t === id) });
  const searchBytes = writeSearch(OUT_DIR); // the compact search index over the topic files just written
  console.log(`wrote search.json ${(searchBytes / 1e6).toFixed(2)} MB`);
  console.log(JSON.stringify({ read: stats.read, repairWords: stats.repairWords, repairedStrings: stats.repairedStrings, drop: stats.drop, afterDrops: stats.afterDrops, dup: stats.dup, afterDedupe: stats.afterDedupe }, null, 1));
  console.log("difficulty:", JSON.stringify(sum.byLevel), "with explanation:", sum.withExplanation, "flagged:", sum.flagged, JSON.stringify(sum.flags));
  const pad = (s, n) => String(s).padEnd(n);
  console.log(pad("topic", 22), pad("total", 7), pad("table", 7), pad("keyword", 8), "fallback");
  let kw = 0, fb = 0, tb = 0;
  for (const id of SUB_IDS) {
    const b = stats.bySubtopic[id]; kw += b.keyword; fb += b.fallback; tb += b.table;
    console.log(pad(id, 22), pad(sum.byTopic[id], 7), pad(b.table, 7), pad(b.keyword, 8), b.fallback);
  }
  console.log(`table-mapped ${tb}, keyword-mapped ${kw}, fallback (no keyword signal) ${fb}`);
  console.log(`wrote ${path.relative(ROOT, OUT_DIR)}/ (index + ${SUB_IDS.length} topic files) ${(bytes / 1e6).toFixed(2)} MB total, largest file ${(biggest / 1e6).toFixed(2)} MB, ${items.length} items`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
