/* functions/_maik_monographs.js — StewardMD drug monographs as cite2 sources (Job M point 1).
 *
 * Loads only the kb/dist/monographs/<Letter>.json shards a question needs:
 * env.ASSETS.fetch in Workers (kept in memory per isolate), the same built
 * files from disk in Node. Shards are built by scripts/build-monograph-shards.mjs
 * from worker/data/gold/*.json, copied word for word, one item per fact with
 * its field name. Nothing here reaches the phone bundle.
 *
 * A monograph source is titled "<Drug> monograph (StewardMD Drugs Database)"
 * and carries the monograph's own refs as given. It is never a Guideline;
 * evidenceStrength (functions/_maik_cite.js) badges it "Drug label" only when
 * those refs name an official label (FDA, DailyMed, EMC, CDSCO).
 */
export const MONO_FIELD_ORDER = ["dosage", "admin", "contra", "preg", "lact", "renal", "hepatic", "interactions", "monitoring", "missed", "overdose"];

// Intent keywords -> fields, checked in this fixed order; the union is emitted
// in MONO_FIELD_ORDER so selection never depends on keyword order.
const FIELD_INTENTS = [
  { fields: ["missed", "dosage"], re: /\b(missed|forgot|forget|skipped|skip a dose|double up|double the dose)\b/i },
  { fields: ["admin", "contra", "interactions", "monitoring", "dosage"], re: /\b(surgery|surgical|procedure|operation|perioper|before (?:the )?(?:procedure|operation|surgery|anaesthesia|anesthesia)|neuraxial|spinal|epidural|dental extraction|hold before|stop before|discontinue before)\b/i },
  { fields: ["interactions", "contra", "dosage"], re: /\b(interact|interaction|cyp3a4|cyp|p-gp|inhibitor|inducer|nsaid|nsaids|alcohol|ssri|anticoagulant|antiplatelet)\b/i },
  { fields: ["preg"], re: /\b(pregnan\w*|gestation\w*|trimester|foetal|fetal)\b/i },
  { fields: ["lact"], re: /\b(breastfeed\w*|lactat\w*|milk)\b/i },
  { fields: ["renal", "dosage"], re: /\b(renal|kidney|creatinine|egfr|gfr|dialysis|esrd)\b/i },
  { fields: ["hepatic", "dosage"], re: /\b(hepatic|liver|child-pugh|child pugh)\b/i },
  { fields: ["overdose"], re: /\b(overdose|overdos\w*|toxicity|poisoning)\b/i },
  { fields: ["contra", "preg", "hepatic", "admin"], re: /\b(contraindicat\w*|avoid in|not (?:to )?use in|should not)\b/i },
  { fields: ["monitoring", "renal", "hepatic"], re: /\b(monitor\w*|surveillance|follow[- ]?up tests?)\b/i },
  { fields: ["dosage", "renal", "hepatic", "contra", "interactions", "missed"], re: /\b(dose|dosage|how much|regimen|twice daily|once daily|three times|frequency|mg\/kg|loading dose)\b/i },
  { fields: ["admin", "missed", "interactions"], re: /\b(switch\w*|chang\w*|stop\w*|stopping|discontinu\w*|taper\w*|bridge|bridging)\b/i }
];
const DEFAULT_FIELDS = ["dosage", "admin", "contra", "interactions", "missed", "monitoring"];

export function fieldsForQuestion(text) {
  const s = String(text || "");
  const picked = new Set();
  FIELD_INTENTS.forEach((it) => { if (it.re.test(s)) it.fields.forEach((f) => picked.add(f)); });
  if (!picked.size) DEFAULT_FIELDS.forEach((f) => picked.add(f));
  return MONO_FIELD_ORDER.filter((f) => picked.has(f));
}

export function monographTitle(drugName) {
  return String(drugName || "Drug") + " monograph (StewardMD Drugs Database)";
}

const OFFICIAL_RE = /\bfda\b|dailymed|cdsco|\bEMC\b/i;
export function isOfficialLabelRefs(refs) {
  const parts = [];
  const push = (v) => {
    if (Array.isArray(v)) v.forEach(push);
    else if (v && typeof v === "object") { if (v.title) parts.push(String(v.title)); if (v.url) parts.push(String(v.url)); }
    else if (v != null) parts.push(String(v));
  };
  push(refs);
  return OFFICIAL_RE.test(parts.join(" "));
}

function normKey(s) {
  return String(s || "").toLowerCase().replace(/\+/g, " ").replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
function compactKey(s) { return normKey(s).replace(/\s+/g, ""); }
function baseField(f) { return String(f || "").split(".")[0]; }

function expandShard(data) {
  if (!data || !Array.isArray(data.drugs)) return [];
  return data.drugs.map((d) => {
    if (!d || !d.n) return null;
    const facts = (Array.isArray(d.facts) ? d.facts : [])
      .map((x) => (Array.isArray(x) ? { f: String(x[0] || ""), t: String(x[1] || "") } : (x && x.f ? { f: String(x.f), t: String(x.t || "") } : null)))
      .filter((x) => x && x.t);
    const refs = Array.isArray(d.refs) ? d.refs : [];
    return {
      name: String(d.n),
      generic: String(d.g || d.n),
      refs,
      official: isOfficialLabelRefs(refs),
      facts
    };
  }).filter(Boolean);
}

/* ---------- shard loading: ASSETS in Workers, disk in Node, in memory ---------- */
const _shardCache = new Map(); // letter -> { src, value }
async function loadShardRaw(env, letter) {
  try {
    if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
      const res = await env.ASSETS.fetch(new Request("https://stewardmd.in/kb/dist/monographs/" + letter + ".json", { method: "GET" }));
      if (!res || !res.ok) return null;
      return await res.json();
    }
    if (typeof process !== "undefined" && process.versions && process.versions.node) {
      const fs = await import("node:fs/promises");
      const raw = await fs.readFile(new URL("../kb/dist/monographs/" + letter + ".json", import.meta.url), "utf8");
      return JSON.parse(raw);
    }
  } catch (e) { return null; }
  return null;
}
export async function loadMonographShard(env, letter) {
  const L = String(letter || "").toUpperCase();
  if (!/^[A-Z]$/.test(L)) return null;
  const src = (env && env.ASSETS) || null;
  const hit = _shardCache.get(L);
  if (hit && hit.src === src) return hit.value;
  const value = expandShard(await loadShardRaw(env, L));
  _shardCache.set(L, { src, value });
  return value;
}

function monoKeys(m) {
  const keys = new Set();
  const add = (s) => {
    const k = normKey(s);
    if (k) keys.add(k);
    const c = compactKey(s);
    if (c) keys.add("!" + c);
  };
  add(m.name);
  add(m.generic);
  add(String(m.generic).replace(/\([^)]*\)/g, " "));
  return keys;
}
function findInShard(drugs, query) {
  const q = normKey(query);
  if (!q || !Array.isArray(drugs)) return null;
  const qc = "!" + compactKey(query);
  for (let i = 0; i < drugs.length; i++) {
    const keys = monoKeys(drugs[i]);
    if (keys.has(q) || keys.has(qc)) return drugs[i];
  }
  // Combination canons ("amoxicillin + clavulanate"): the monograph keyed by
  // its components in any separator form matches the compact key above; a
  // single component naming a combination record counts too.
  const parts = q.split(" ").filter((w) => w.length >= 5);
  for (let i = 0; i < drugs.length; i++) {
    const keys = monoKeys(drugs[i]);
    let hit = false;
    keys.forEach((k) => {
      if (k.charAt(0) === "!") return;
      if (parts.some((p) => (" " + k + " ").indexOf(" " + p + " ") >= 0)) hit = true;
    });
    if (hit) return drugs[i];
  }
  return null;
}

/* Resolve drug names (FreeCheck canons or plain names) to monographs.
 * Only the needed shards load. Returns [{ query, mono }] in first-seen order,
 * one entry per distinct monograph. */
export async function findMonographs(env, names) {
  const seenQ = new Set();
  const byLetter = new Map();
  const order = [];
  (Array.isArray(names) ? names : []).forEach((raw) => {
    const q = String(raw || "").trim();
    if (!q) return;
    const k = normKey(q);
    if (!k || seenQ.has(k)) return;
    seenQ.add(k);
    const letter = (k.charAt(0) || "").toUpperCase();
    if (!/^[A-Z]$/.test(letter)) return;
    if (!byLetter.has(letter)) byLetter.set(letter, []);
    byLetter.get(letter).push(q);
    order.push(q);
  });
  const found = new Map();
  await Promise.all([...byLetter.keys()].sort().map(async (letter) => {
    const drugs = await loadMonographShard(env, letter);
    if (!drugs) return;
    byLetter.get(letter).forEach((q) => {
      const m = findInShard(drugs, q);
      if (m) found.set(normKey(q), m);
    });
  }));
  const seenMono = new Set();
  const out = [];
  order.forEach((q) => {
    const m = found.get(normKey(q));
    if (!m || seenMono.has(m.name)) return;
    seenMono.add(m.name);
    out.push({ query: q, mono: m });
  });
  return out;
}

const FIT_STOP = new Set(("about above after again against also among another before being below between both could during each either every first found from further given have having here however include includes including into itself large likely many might more most much must neither never next none only other others over patient patients adult adults acute chronic severe same several should since some such than that their them then there these they this those through thus under until used using usually very well were what when where which while with within without would your dose doses daily days week weeks month months year years clinical consider considered recommended recommend treatment therapy management give gives given start starts started use uses used using orally intravenous route tablet tablets twice daily once").split(" "));
function fitTokens(t) {
  const out = new Set();
  String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").split(/\s+/).forEach((w0) => {
    let w = w0;
    if (w.length > 4 && w.endsWith("ies")) w = w.slice(0, -3) + "y";
    else if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
    if (w.length >= 4 && !FIT_STOP.has(w) && !/^\d+$/.test(w)) out.add(w);
  });
  return out;
}

/* Facts that fit a hint text: fields chosen for the hint, then ranked by
 * shared content words (score desc, fixed field order, text asc — always the
 * same pick for the same hint). At most `cap` facts. */
export function selectMonoFacts(mono, hintText, opts) {
  opts = opts || {};
  if (!mono || !Array.isArray(mono.facts) || !mono.facts.length) return [];
  const cap = Math.max(1, Math.min(24, Number(opts.cap) || 8));
  const fields = new Set(opts.fields || fieldsForQuestion(hintText));
  let pool = mono.facts.filter((f) => fields.has(baseField(f.f)));
  if (!pool.length) pool = mono.facts.slice();
  const hintTok = fitTokens(hintText);
  const ranked = pool.map((f) => {
    let score = 0;
    if (hintTok.size) {
      const ft = fitTokens(f.t);
      hintTok.forEach((w) => { if (ft.has(w)) score++; });
    }
    const fi = MONO_FIELD_ORDER.indexOf(baseField(f.f));
    return { f: f.f, t: f.t, score, fi: fi < 0 ? 99 : fi };
  });
  ranked.sort((a, b) => (b.score - a.score) || (a.fi - b.fi) || (a.f < b.f ? -1 : a.f > b.f ? 1 : 0) || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  // One best fact per chosen field first, so a field the question asked for
  // (missed, after a dose question) is never ranked out by busier fields;
  // the remaining places fill in ranked order.
  const picked = [];
  const used = new Set();
  MONO_FIELD_ORDER.forEach((field) => {
    if (picked.length >= cap) return;
    const best = ranked.find((r) => baseField(r.f) === field && !used.has(r));
    if (best) { used.add(best); picked.push(best); }
  });
  ranked.forEach((r) => { if (picked.length < cap && !used.has(r)) { used.add(r); picked.push(r); } });
  return picked.slice(0, cap).map((r) => ({ f: r.f, t: r.t }));
}

// One terminated, capital-led item per fact, so the judge's passage splitter
// keeps each fact whole instead of merging it into its neighbours. Each fact
// carries the drug name so a fact that never repeats it (a missed-dose line)
// still ranks for statements naming the drug. The fact wording itself is
// unchanged (only the trailing full stop is normalised).
export function monoSourceText(facts, drugName) {
  return (Array.isArray(facts) ? facts : []).map((f) => {
    const label = String(f.f || "").charAt(0).toUpperCase() + String(f.f || "").slice(1);
    const t = String(f.t || "").replace(/\s+/g, " ").trim().replace(/\.$/, "");
    return label + (drugName ? " (" + drugName + ")" : "") + ": " + t + ".";
  }).join(" ").replace(/\s+/g, " ").trim();
}
