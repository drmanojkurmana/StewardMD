/* functions/_maik_dose_sources.js — owned dose-line lookup for the cite2 checker (Job K step 2).
 *
 * After the first judge pass, a dose/threshold/named-drug statement with no source is looked up
 * in what StewardMD owns: every clinical protocol line and every drug-index (treatment) line
 * that names BOTH the claim's drug AND the claim's condition. Pure free-text search, no model
 * call. The caller hands the found lines to the judge as extra sources (at most 6 per drug).
 *
 * Corpus: in Node (tests, local dev) the real kb/clinical-protocols/*.json +
 * kb/treatments/*.json on disk. In Workers (no fs) the lines the client package already
 * carries: the matched protocol's dose lines plus the treatment dosing rows. Entries keep
 * the protocol's own title so the sheet can show it (Job K step 6).
 */
import FreeCheck from "../kb/ai/maik-freecheck.js";
import FreeCheckData from "../kb/ai/maik-freecheck-data.js";

if (FreeCheck && FreeCheck.setDefaultData && FreeCheckData) FreeCheck.setDefaultData(FreeCheckData);
const APP_INDEX = (FreeCheck && FreeCheck.buildAppIndex) ? FreeCheck.buildAppIndex(FreeCheckData) : { lex: null };

const STOP = new Set(("about above after again against also among another before being below between both could during each either every first found from further given have having here however include includes including into itself large likely many might more most much must neither never next none only other others over patient patients adult adults acute chronic severe same several should since some such than that their them then there these they this those through thus under until used using usually very well were what when where which while with within without would your dose doses daily days week weeks month months year years clinical consider considered recommended recommend treatment therapy management give gives given start starts started use uses used using orally intravenous route tablet tablets twice daily once anticoagulation anticoagulant anticoagulate risk risks").split(" "));

function norm(t) {
  return String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
function stem(w) {
  if (w.length > 4 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 4 && w.endsWith("ses")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}
function tokens(t) {
  return norm(t).split(" ").filter(Boolean).map(stem);
}
function wordIn(needle, hayNorm) {
  if (!needle) return false;
  return (" " + hayNorm + " ").indexOf(" " + needle + " ") >= 0;
}

// Drug canons FreeCheck finds in a claim ("apixaban", "co-trimoxazole" -> as lexicon holds it).
export function drugCanonsOf(text) {
  const out = new Set();
  try {
    if (FreeCheck && FreeCheck.extractFacts) {
      const fc = FreeCheck.extractFacts(String(text || ""), APP_INDEX.lex);
      (fc.drugs || []).forEach((d) => { if (d && d.canon) out.add(String(d.canon).toLowerCase()); });
    }
  } catch (e) {}
  return [...out];
}

function drugMatchesLine(canon, lineNorm) {
  const c = norm(canon);
  if (!c) return false;
  if (wordIn(c, lineNorm)) return true;
  // Combination canons ("amoxicillin + clavulanate"): a component naming the drug counts.
  if (c.indexOf(" ") >= 0) {
    const parts = c.split(" ").filter((w) => w.length >= 4 && w !== "acid");
    if (parts.some((p) => wordIn(p, lineNorm))) return true;
  }
  return false;
}

// Distinctive condition words for a claim, from the package (grounded disease, protocol, topic,
// question words). Drug names and question-frame words never count as the condition.
export function conditionTermsOf(pkg, question, topic, excludeDrugs) {
  const parts = [];
  const g = pkg && Array.isArray(pkg.grounding) ? pkg.grounding : [];
  g.slice(0, 2).forEach((x) => { if (x) { parts.push(x.name || ""); parts.push(String(x.diseaseId || "").replace(/_/g, " ")); } });
  if (pkg && pkg.protocol) parts.push(pkg.protocol.title || "");
  if (topic) parts.push(String(topic));
  if (question) parts.push(String(question));
  const drugWords = new Set();
  (excludeDrugs || []).forEach((d) => tokens(d).forEach((w) => drugWords.add(w)));
  const out = new Set();
  parts.join(" ").split(/[^a-z0-9]+/i).forEach((raw) => {
    const w = stem(raw.toLowerCase());
    if (w.length < 3 || STOP.has(w) || drugWords.has(w)) return;
    out.add(w);
  });
  return [...out];
}

function conditionMatches(terms, entry) {
  const search = entry._searchNorm || norm(entry.searchText || "");
  const strong = terms.filter((w) => w.length >= 5);
  if (strong.some((w) => wordIn(w, search))) return true;
  const short = terms.filter((w) => w.length >= 3 && w.length < 5);
  return short.filter((w) => wordIn(w, search)).length >= 2;
}

/* claims: [{ text, drugs: [canon] }]; corpus: [{ title, kind, searchText, line }]
 * Returns [{ title, kind, lines: [...] }] grouped by source title, at most `perDrug` lines
 * per drug across the whole corpus. A line qualifies only when it names the drug AND its
 * entry names the condition. */
export function findDoseLines(claims, corpus, opts) {
  const perDrug = Math.max(1, Math.min(6, (opts && opts.perDrug) || 6));
  const entries = Array.isArray(corpus) ? corpus : [];
  entries.forEach((e) => { if (!e._searchNorm) e._searchNorm = norm(e.searchText || e.title || ""); });
  const byDrugCount = new Map();
  const byTitle = new Map();
  const order = [];
  const seenLine = new Set();
  (Array.isArray(claims) ? claims : []).forEach((claim) => {
    const terms = (claim && claim.terms) || [];
    const lineNormCache = new Map();
    (claim && claim.drugs || []).forEach((canon0) => {
      const canon = String(canon0 || "").toLowerCase();
      if (!canon || (byDrugCount.get(canon) || 0) >= perDrug) return;
      // Rank every qualifying line by how much of the condition it names, so the protocol
      // actually about this condition outranks a passing mention elsewhere; corpus order
      // only breaks ties. The per-drug cap then keeps the best lines, not the first.
      const cands = [];
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e || !e.line) continue;
        if (!conditionMatches(terms, e)) continue;
        let ln = lineNormCache.get(e.line);
        if (ln == null) { ln = norm(e.line); lineNormCache.set(e.line, ln); }
        if (!drugMatchesLine(canon, ln)) continue;
        const key = e.line.toLowerCase().slice(0, 160);
        if (seenLine.has(key)) continue;
        let score = 0;
        terms.forEach((w) => {
          if (wordIn(w, e._searchNorm)) score += w.length >= 5 ? 2 : 1;
          if (wordIn(w, ln)) score += 1;
        });
        cands.push({ e, key, score, i });
      }
      cands.sort((a, b) => (b.score - a.score) || (a.i - b.i));
      for (let k = 0; k < cands.length; k++) {
        if ((byDrugCount.get(canon) || 0) >= perDrug) break;
        const c = cands[k];
        seenLine.add(c.key);
        byDrugCount.set(canon, (byDrugCount.get(canon) || 0) + 1);
        let grp = byTitle.get(c.e.title);
        if (!grp) { grp = { title: c.e.title, kind: c.e.kind || "kb", lines: [] }; byTitle.set(c.e.title, grp); order.push(grp); }
        if (grp.lines.length < 24) grp.lines.push(String(c.e.line).replace(/\s+/g, " ").trim());
      }
    });
  });
  return order;
}

function dosingLine(d) {
  if (!d || !(d.drug || d.composition)) return "";
  const parts = [d.dose, d.route, d.freq || d.frequency, d.duration && ("for " + d.duration)].filter(Boolean);
  return (d.composition || d.drug) + (parts.length ? ": " + parts.join(" ") : "") + (d.why ? " - " + d.why : "");
}

// Lines the client package already carries (Workers path, and a supplement in Node).
export function corpusFromPackage(pkg) {
  const out = [];
  const p = pkg && pkg.protocol;
  if (p && (p.lines || p.linesText)) {
    const lines = Array.isArray(p.lines) ? p.lines : String(p.linesText || "").split("\n");
    const searchText = [p.title, p.id, p.summary].filter(Boolean).join(" ");
    lines.forEach((line) => { const t = String(line || "").trim(); if (t.length >= 8) out.push({ title: p.title || "StewardMD clinical protocol", kind: "protocol", searchText, line: t }); });
  }
  const trt = pkg && pkg.treatment;
  if (trt && typeof trt === "object") {
    const gname = (Array.isArray(pkg.grounding) && pkg.grounding[0] && (pkg.grounding[0].name || pkg.grounding[0].diseaseId)) || "";
    const add = (reg) => {
      (reg && Array.isArray(reg.dosing) ? reg.dosing : []).forEach((d) => {
        const line = dosingLine(d);
        if (line) out.push({ title: "StewardMD Drug Index", kind: "drugindex", searchText: [gname, reg.line || "", reg.regimenLabel || ""].join(" "), line });
      });
    };
    add(trt.default);
    (trt.alternatives || []).slice(0, 4).forEach(add);
  }
  return out;
}

let _nodeCorpus = null;
async function nodeCorpus() {
  if (_nodeCorpus) return _nodeCorpus;
  const out = [];
  try {
    if (typeof process === "undefined" || !process.versions || !process.versions.node) return (_nodeCorpus = []);
    const fs = await import("node:fs/promises");
    const base = new URL("../kb/", import.meta.url);
    const protoDir = new URL("clinical-protocols/", base);
    const files = (await fs.readdir(protoDir)).filter((f) => f.endsWith(".json") && f !== "index.json").sort();
    for (const f of files) {
      let d;
      try { d = JSON.parse(await fs.readFile(new URL(f, protoDir), "utf8")); } catch (e) { continue; }
      if (!d || !d.id) continue;
      const searchText = [d.title, d.id.replace(/-/g, " "), (d.aliases || []).join(" "), d.subject || ""].join(" ");
      (d.sections || []).forEach((s) => {
        (s.items || []).forEach((item) => {
          const line = String(item || "").replace(/\s+/g, " ").trim();
          if (line.length >= 12) out.push({ title: d.title || d.id, kind: "protocol", searchText, line });
        });
      });
      (d.drugs || []).forEach((x) => {
        if (!x || !x.name) return;
        const line = x.name + ": " + (x.dose || "") + (x.notes ? ". " + x.notes : "");
        out.push({ title: d.title || d.id, kind: "protocol", searchText, line: line.replace(/\s+/g, " ").trim() });
      });
    }
    const treatDir = new URL("treatments/", base);
    const tfiles = (await fs.readdir(treatDir)).filter((f) => f.endsWith(".json")).sort();
    for (const f of tfiles) {
      let d;
      try { d = JSON.parse(await fs.readFile(new URL(f, treatDir), "utf8")); } catch (e) { continue; }
      const searchText = [String((d && d.diseaseId) || "").replace(/_/g, " "), d && d.id || ""].join(" ");
      ((d && d.recommendations) || []).forEach((r) => {
        const st = [searchText, r.line || "", r.regimenLabel || ""].join(" ");
        ((r && r.drugRefs) || []).forEach((dr) => {
          const line = dosingLine(dr);
          if (line) out.push({ title: "StewardMD Drug Index", kind: "drugindex", searchText: st, line });
        });
        ((r && r.dosing) || []).forEach((dr) => {
          const line = dosingLine(dr);
          if (line) out.push({ title: "StewardMD Drug Index", kind: "drugindex", searchText: st, line });
        });
      });
    }
  } catch (e) { return (_nodeCorpus = []); }
  return (_nodeCorpus = out);
}

/* The owned corpus for one /cite call: package lines first (the matched protocol, in hand),
 * then, where the filesystem exists, every protocol + treatment line. Deduped by line text. */
export async function loadOwnedDoseCorpus(pkg, opts) {
  opts = opts || {};
  if (Array.isArray(opts.corpus)) return opts.corpus;
  const own = corpusFromPackage(pkg);
  let all = own;
  try { all = own.concat(await nodeCorpus()); } catch (e) {}
  const seen = new Set(), out = [];
  all.forEach((e) => {
    const k = String(e.line || "").toLowerCase().slice(0, 160);
    if (!k || seen.has(k)) return;
    seen.add(k); out.push(e);
  });
  return out;
}
