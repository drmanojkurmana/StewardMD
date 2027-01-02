/* functions/_maik_protocol_dose.js — Job V: the picked protocol's dose beats
 * the general drug dose (cite2 only; every caller gates on cite2).
 *
 * Shared helper answering one question: does a picked protocol give a dose,
 * route or duration for drug X? Drug rows and section lines both count, drug
 * identity goes through the FreeCheck canons (brands and synonyms included)
 * plus a small synonym/salt/formulation normalisation for the names the
 * lexicon splits or misses (suxamethonium = succinylcholine, plain
 * amphotericin, "Succinyl Choline Chloride"). Combination rows match on
 * either component.
 *
 * Also parses doses/durations with the kind flags the /cite gate compares
 * (loading vs maintenance, renal-adjusted, paediatric, per-kg vs absolute,
 * frequency), strips general dosing facts out of monograph/KB text for a
 * protocol-dosed drug, and applies the /cite protocol-dose gate: a dose or
 * duration supported only outside the picked protocol, when the protocol
 * gives a different one of the same kind, is a conflict shown against the
 * protocol line; the same dose cites the protocol instead.
 */
import { drugCanonsOf } from "./_maik_dose_sources.js";
import { splitSourceItems } from "./_maik_judge.js";
import { protocolPartsWithSections } from "./_maik_protocol_pick.js";
import { patientModifiers } from "./_maik_patient_fit.js";
import FreeCheck from "../kb/ai/maik-freecheck.js";
import FreeCheckData from "../kb/ai/maik-freecheck-data.js";

if (FreeCheck && FreeCheck.setDefaultData && FreeCheckData) FreeCheck.setDefaultData(FreeCheckData);
const APP_INDEX = (FreeCheck && FreeCheck.buildAppIndex) ? FreeCheck.buildAppIndex(FreeCheckData) : { lex: null };

/* ---------- drug identity: canons + synonyms, salts, formulations ---------- */
const SYNONYM_PAIRS = [
  ["suxamethonium", "succinylcholine"],
  ["amphotericin", "amphotericin b"],
  ["acetaminophen", "paracetamol"],
  ["adrenaline", "epinephrine"],
  ["noradrenaline", "norepinephrine"],
  ["salbutamol", "albuterol"],
  ["frusemide", "furosemide"],
  ["lignocaine", "lidocaine"],
  ["aciclovir", "acyclovir"],
  ["ciclosporin", "cyclosporine"],
  ["cefalexin", "cephalexin"],
  ["rifampin", "rifampicin"],
  ["thyroxine", "levothyroxine"],
  ["coamoxiclav", "amoxicillin-clavulanate"]
];
const SYN_MAP = new Map();
SYNONYM_PAIRS.forEach(([a, b]) => {
  if (!SYN_MAP.has(a)) SYN_MAP.set(a, new Set());
  if (!SYN_MAP.has(b)) SYN_MAP.set(b, new Set());
  SYN_MAP.get(a).add(b); SYN_MAP.get(b).add(a);
});
const SALT_WORDS = new Set(["chloride", "hydrochloride", "sulphate", "sulfate", "bromide", "mesylate", "besylate", "tosylate", "phosphate", "sodium", "potassium"]);
const FORM_WORDS = new Set(["lipid", "liposomal", "conventional"]);
function normDrug(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}
function stripSalt(k) {
  const w = k.split(" ").filter(Boolean);
  while (w.length > 1 && SALT_WORDS.has(w[w.length - 1])) w.pop();
  return w.join(" ");
}
function stripForm(k) {
  const w = k.split(" ").filter((x) => x && !FORM_WORDS.has(x));
  return w.join(" ");
}
function addKey(set, raw) {
  const k = normDrug(raw);
  if (!k) return;
  set.add(k);
  set.add("!" + k.replace(/\s+/g, ""));
}
function addVariants(set, name) {
  const base = normDrug(name);
  if (!base) return;
  addKey(set, base);
  addKey(set, stripSalt(base));
  addKey(set, stripForm(base));
  addKey(set, stripForm(stripSalt(base)));
  const stripped = stripForm(stripSalt(base));
  [base, stripped].forEach((k) => {
    const partners = SYN_MAP.get(k);
    if (partners) partners.forEach((p) => {
      addKey(set, p); addKey(set, stripSalt(p)); addKey(set, stripForm(p));
      const pp = SYN_MAP.get(p);
      if (pp) pp.forEach((p2) => addKey(set, p2));
    });
  });
}
const _keysCache = new Map();
export function drugKeysFor(input) {
  const raw = String(input || "");
  const cacheKey = raw.toLowerCase().slice(0, 200);
  const hit = _keysCache.get(cacheKey);
  if (hit) return hit;
  const out = new Set();
  const canons = drugCanonsOf(raw);
  const names = canons.length ? canons : [raw];
  names.forEach((name) => {
    addVariants(out, name);
    // Combination rows/canons: each component is an identity of its own.
    String(name).split(/\s*\+\s*|\s+and\s+|\//).concat(String(name).indexOf("-") >= 0 && String(name).indexOf(" ") < 0 ? String(name).split("-") : []).forEach((part) => {
      if (part && normDrug(part) !== normDrug(name)) addVariants(out, part);
    });
  });
  _keysCache.set(cacheKey, out);
  return out;
}
export function textMentionsDrug(text, drugInput) {
  const t = String(text || "");
  if (!t || !drugInput) return false;
  const dk = drugKeysFor(drugInput);
  const canons = drugCanonsOf(t);
  for (const c of canons) {
    const ck = drugKeysFor(c);
    let hit = false;
    ck.forEach((k) => { if (dk.has(k)) hit = true; });
    if (hit) return true;
  }
  const nt = " " + normDrug(t) + " ";
  const ct = normDrug(t).replace(/\s+/g, "");
  let hit = false;
  dk.forEach((k) => {
    if (hit) return;
    if (k.charAt(0) === "!") { if (k.length >= 7 && ct.indexOf(k.slice(1)) >= 0) hit = true; }
    else if (k.length >= 4 && nt.indexOf(" " + k + " ") >= 0) hit = true;
  });
  return hit;
}

/* ---------- dose / duration / route parsing with kind flags ---------- */
const DOSE_RE = /(\d+(?:\.\d+)?)(?:\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?))?\s*(mcg|µg|ug|mg|gm|g|units?|iu|ml|mmol|meq)\b\s*(?:\/\s*(kg)\s*(?:\/\s*([a-z]+))?|\/\s*([a-z]+))?/gi;
const FREQ_PATTERNS = [
  [/(\d+(?:\.\d+)?)\s*hourly|q\s*(\d+(?:\.\d+)?)\s*h\b/i, (m) => { const h = parseFloat(m[1] || m[2]); return h > 0 ? 24 / h : null; }],
  [/q\s*(\d+(?:\.\d+)?)\s*h\b/i, (m) => { const h = parseFloat(m[1]); return h > 0 ? 24 / h : null; }],
  [/\b(three|3)\s*times\s+(?:a\s+)?day|^\s*tid\b|\btds\b/i, () => 3],
  [/\btwice\s+(?:a\s+)?day|\bbd\b|\bb\.d\.\b/i, () => 2],
  [/\bonce\s+(?:a\s+)?day|\bod\b|\bqd\b|\bdaily\b|\bonce\s+daily\b/i, () => 1],
  [/\bfour\s+times\s+(?:a\s+)?day|\bqid\b/i, () => 4]
];
function freqPerDay(text) {
  const t = " " + String(text || "").toLowerCase() + " ";
  for (const [re, fn] of FREQ_PATTERNS) {
    const m = re.exec(t);
    if (m) { const v = fn(m); if (v != null) return v; }
  }
  return null;
}
const ROUTE_RE = /\b(intravenous|orally|oral|intramuscular|subcutaneous|nebulised|nebulized|inhaled|rectal|sublingual|topical|iv|im|sc|po)\b/gi;
function routeSet(text) {
  const out = new Set();
  let m;
  ROUTE_RE.lastIndex = 0;
  while ((m = ROUTE_RE.exec(String(text || "")))) {
    let r = m[1].toLowerCase();
    if (r === "iv") r = "intravenous"; else if (r === "im") r = "intramuscular";
    else if (r === "sc") r = "subcutaneous"; else if (r === "po" || r === "orally") r = "oral";
    else if (r.startsWith("nebulis") || r.startsWith("nebuliz")) r = "nebulised";
    out.add(r);
  }
  return out;
}
function unitNorm(u) {
  const t = String(u || "").toLowerCase();
  if (t === "g" || t === "gm") return { fam: "mass", mult: 1000 };
  if (t === "mcg" || t === "µg" || t === "ug") return { fam: "mass", mult: 0.001 };
  if (t === "mg") return { fam: "mass", mult: 1 };
  if (t === "ml") return { fam: "volume", mult: 1 };
  if (t === "units" || t === "unit" || t === "iu") return { fam: "units", mult: 1 };
  if (t === "mmol") return { fam: "mmol", mult: 1 };
  if (t === "meq") return { fam: "meq", mult: 1 };
  return { fam: t, mult: 1 };
}
const CHILD_RE = /\b(?:child(?:ren)?|paediatric|pediatric|infant\w*|neonat\w*|baby|babies|toddler\w*|adolescen\w*)\b/i;
const RENAL_RE = /\b(?:renal|creatinine|crcl|egfr|dialysis|kidney)\b/i;
function basisOf(m) {
  const perKg = m[4];
  const denom = String(perKg ? (m[5] || "") : (m[6] || "")).toLowerCase();
  if (perKg) {
    if (denom === "day" || denom === "d") return "perkg-day";
    if (denom === "h" || denom === "hour" || denom === "hours") return "perkg-hour";
    if (denom === "min" || denom === "minute" || denom === "minutes") return "perkg-min";
    return "perkg-dose";
  }
  if (denom === "day" || denom === "d") return "per-day";
  if (denom === "h" || denom === "hour" || denom === "hours") return "per-hour";
  if (denom === "kg") return "perkg-dose";
  return "absolute";
}
/* Every dose figure in a clause, with its kind flags read from the words of
 * the same clause segment (loading/maintenance, renal, paediatric). */
export function parseDoses(clause, context) {
  const t = String(clause || "");
  const ctx = context || {};
  const out = [];
  DOSE_RE.lastIndex = 0;
  let m;
  const spans = [];
  while ((m = DOSE_RE.exec(t))) spans.push({ m, idx: m.index, end: m.index + m[0].length });
  spans.forEach((sp, i) => {
    const segStart = i === 0 ? 0 : spans[i - 1].end;
    const segEnd = i + 1 < spans.length ? spans[i + 1].idx : t.length;
    const segBefore = t.slice(segStart, sp.idx);
    const segAfter = t.slice(sp.end, segEnd);
    const segAround = t.slice(segStart, segEnd);
    const hasLoadingBefore = /\bloading\b/i.test(t.slice(0, sp.idx));
    let phase = "none";
    if (/\bloading\b/i.test(segAfter)) phase = "loading";
    else if (/\bmaintenance\b/i.test(segBefore) || /\bmaintenance\b/i.test(segAfter)) phase = "maintenance";
    else if (hasLoadingBefore && /\bthen\b/i.test(segBefore)) phase = "maintenance";
    else if (/\bloading\b/i.test(segBefore)) phase = "loading";
    const un = unitNorm(sp.m[3]);
    const lo = parseFloat(sp.m[1]) * un.mult;
    const hi = sp.m[2] ? parseFloat(sp.m[2]) * un.mult : lo;
    out.push({
      lo, hi, fam: un.fam,
      basis: basisOf(sp.m),
      freq: freqPerDay(t.slice(sp.idx, Math.min(segEnd, sp.end + 36))),
      phase,
      renal: RENAL_RE.test(segAround) || RENAL_RE.test(t) || !!ctx.renal,
      peds: CHILD_RE.test(segAround) || CHILD_RE.test(t) || !!ctx.peds,
      raw: sp.m[0], idx: sp.idx, end: sp.end
    });
  });
  return out;
}
const DUR_RE = /(\d+(?:\.\d+)?)(?:\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?))?\s*(days?|weeks?|wks?|months?|mos?|years?|yrs?)\b/gi;
function durFactor(u) {
  const t = String(u || "").toLowerCase();
  if (t.startsWith("week") || t === "wk" || t === "wks") return 7;
  if (t.startsWith("month") || t.startsWith("mo")) return 30;
  if (t.startsWith("year") || t.startsWith("yr")) return 365;
  return 1;
}
export function parseDurations(clause, context) {
  const t = String(clause || "");
  const ctx = context || {};
  const out = [];
  DUR_RE.lastIndex = 0;
  let m;
  while ((m = DUR_RE.exec(t))) {
    const before = t.slice(Math.max(0, m.index - 24), m.index).toLowerCase();
    const after = t.slice(m.index + m[0].length, m.index + m[0].length + 16).toLowerCase();
    if (/\baged?\b[^,;]{0,16}$/.test(before) || /^\s*(?:old|years?\s+old)\b/.test(after)) continue;
    const f = durFactor(m[3]);
    const lo = parseFloat(m[1]) * f;
    const hi = m[2] ? parseFloat(m[2]) * f : lo;
    const seg = t.slice(Math.max(0, m.index - 60), m.index + m[0].length + 30);
    out.push({
      lo, hi, minOnly: /\bat least\b/i.test(seg) || /\bminimum\b/i.test(seg),
      peds: CHILD_RE.test(seg) || !!ctx.peds,
      renal: RENAL_RE.test(seg) || !!ctx.renal,
      raw: m[0], idx: m.index, end: m.index + m[0].length
    });
  }
  return out;
}
export function clauseHasDosing(clause) {
  const t = String(clause || "");
  if (parseDoses(t).length) return true;
  if (parseDurations(t).length) return true;
  return routeSet(t).size > 0 && freqPerDay(t) != null;
}
function splitClauses(text) {
  const prot = String(text || "").replace(/(\d)\.(\d)/g, "$1<DEC>$2");
  return prot.split(/[;.\n]+/).map((s) => s.trim().split("<DEC>").join(".")).filter(Boolean);
}
function doseKindKey(d) {
  return [d.basis, d.fam, d.phase, d.renal ? "renal" : "-", d.peds ? "peds" : "-"].join("|");
}
function durKindKey(d) {
  return [d.peds ? "peds" : "-", d.renal ? "renal" : "-"].join("|");
}
function rangeOf(d, useFreq) {
  const f = useFreq && d.freq != null ? d.freq : 1;
  return { lo: d.lo * f, hi: d.hi * f };
}
function containsRange(container, item) {
  return item.lo >= container.lo - 1e-9 && item.hi <= container.hi + 1e-9;
}
/* Figures of one clause attributed to one drug: a dose belongs to the nearest
 * drug named before it ("rocuronium 1.2 or suxamethonium 1.5"), a duration
 * before the regimen list belongs to the drugs it introduces. When the
 * lexicon names no drug in the clause, a phrase/compact match attributes the
 * whole clause (the Succinyl Choline Chloride case). */
export function clauseFiguresForDrug(clause, drugInput, context) {
  const t = String(clause || "");
  const ctx = context || {};
  const dk = drugKeysFor(drugInput);
  let mentions = [];
  try {
    if (FreeCheck && FreeCheck.extractFacts) {
      const fc = FreeCheck.extractFacts(t, APP_INDEX.lex);
      mentions = (fc.drugs || []).filter((d) => d && d.canon && d.end >= d.pos);
    }
  } catch (e) { mentions = []; }
  const isX = (mn) => {
    const ck = drugKeysFor(mn.canon);
    let hit = false;
    ck.forEach((k) => { if (dk.has(k)) hit = true; });
    return hit;
  };
  // FreeCheck positions drift on longer clauses; re-anchor each mention on
  // its own raw words (searched in order) so dose attribution lines up.
  let cursor = 0;
  mentions.forEach((mn) => {
    const low = t.toLowerCase();
    const needles = [mn.raw, mn.canon, String(mn.canon || "").split(/[\s+\-\/]+/).filter((w) => w.length >= 5)[0] || ""]
      .map((n) => String(n || "").toLowerCase()).filter(Boolean);
    let at = -1, atLen = 0;
    for (const nd of needles) { at = low.indexOf(nd, cursor); if (at >= 0) { atLen = nd.length; break; } }
    if (at >= 0) { mn.pos = at; mn.end = at + atLen; cursor = mn.end; }
  });
  const xMentions = mentions.filter(isX);
  const fallbackAll = mentions.length === 0 || xMentions.length === 0;
  const mentioned = fallbackAll ? textMentionsDrug(t, drugInput) : true;
  const nearestBefore = (pos) => {
    let best = null;
    mentions.forEach((mn) => { if (mn.end <= pos && (!best || mn.end > best.end)) best = mn; });
    return best;
  };
  const doses = [], durations = [];
  if (mentioned) {
    parseDoses(t, ctx).forEach((d) => {
      if (fallbackAll) { doses.push(d); return; }
      const before = nearestBefore(d.idx);
      if (before) { if (isX(before)) doses.push(d); return; }
      const next = mentions.filter((mn) => mn.pos >= d.end).sort((a, b) => a.pos - b.pos)[0];
      if (next && isX(next) && next.pos - d.end <= 60) doses.push(d);
    });
    parseDurations(t, ctx).forEach((d) => {
      if (fallbackAll) { durations.push(d); return; }
      const before = nearestBefore(d.idx);
      if (before) { if (isX(before)) durations.push(d); return; }
      // Before any drug is named: the duration of the regimen the clause lists.
      if (xMentions.length) durations.push(d);
    });
  }
  return { doses, durations, routes: mentioned ? routeSet(t) : new Set(), mentioned };
}

/* ---------- protocol entries: drug rows and lines of one source ---------- */
function childrenOnlyText(t) {
  const s = String(t || "");
  return CHILD_RE.test(s) && !/\badult\w*\b/i.test(s);
}
function entryParts(source) {
  if (!source || typeof source !== "object") return [];
  const population = String(source.population || "");
  if (Array.isArray(source.sections) || Array.isArray(source.drugs)) {
    return protocolPartsWithSections(source).map((p) => ({ line: p.text, title: p.title || "", population }));
  }
  if (Array.isArray(source.fullParts) && source.fullParts.length) {
    const titles = Array.isArray(source.partSections) ? source.partSections : [];
    return source.fullParts.map((p, i) => ({ line: String(p || "").replace(/\s+/g, " ").trim(), title: String(titles[i] || ""), population }));
  }
  if (Array.isArray(source.lines) || source.linesText || Array.isArray(source.drugs)) {
    const lines = Array.isArray(source.lines) ? source.lines : String(source.linesText || "").split("\n");
    const out = lines.map((l) => ({ line: String(l || "").replace(/\s+/g, " ").trim(), title: "", population }));
    (Array.isArray(source.drugs) ? source.drugs : []).forEach((d) => {
      if (!d || !(d.name || d.drug)) return;
      const line = [String(d.name || d.drug), d.dose ? ": " + String(d.dose) : "", d.notes ? " " + String(d.notes) : ""].join("").replace(/\s+/g, " ").trim();
      out.push({ line, title: "", population });
    });
    return out;
  }
  if (source.text) {
    return splitSourceItems(String(source.text)).map((l) => ({ line: String(l || "").replace(/\s+/g, " ").trim(), title: "", population }));
  }
  return [];
}
export function protocolDoseEntries(source) {
  const out = [];
  entryParts(source).forEach((part) => {
    if (!part.line || part.line.length < 8) return;
    const ctx = {
      peds: childrenOnlyText(part.population) || childrenOnlyText(part.title),
      renal: RENAL_RE.test(part.title || "")
    };
    const clauses = splitClauses(part.line).map((clause) => ({
      text: clause, ctx,
      doses: parseDoses(clause, ctx),
      durations: parseDurations(clause, ctx),
      routes: routeSet(clause)
    })).filter((c) => c.doses.length || c.durations.length || (c.routes.size && freqPerDay(c.text) != null));
    if (clauses.length) out.push({ line: part.line, title: part.title || "", population: part.population || "", clauses });
  });
  return out;
}
function entryMatchesForDrug(entry, drugInput) {
  const hits = [];
  (entry.clauses || []).forEach((cl) => {
    const fig = clauseFiguresForDrug(cl.text, drugInput, cl.ctx);
    if (fig.mentioned && (fig.doses.length || fig.durations.length || (fig.routes.size && freqPerDay(cl.text) != null))) {
      hits.push({ text: cl.text, doses: fig.doses, durations: fig.durations, routes: fig.routes });
    }
  });
  return hits;
}
/* Does this (picked) protocol give a dose, route or duration for drugX?
 * sources: picked-protocol source objects or raw protocol records. */
export function protocolGivesDoseForDrug(sources, drugInput) {
  const list = Array.isArray(sources) ? sources : [];
  const matches = [];
  list.forEach((src, si) => {
    protocolDoseEntries(src).forEach((entry) => {
      const hits = entryMatchesForDrug(entry, drugInput);
      if (!hits.length) return;
      const doses = [], durations = [], routes = new Set();
      hits.forEach((c) => { doses.push.apply(doses, c.doses); durations.push.apply(durations, c.durations); c.routes.forEach((r) => routes.add(r)); });
      matches.push({ sourceIndex: si + 1, line: entry.line, doses, durations, routes: [...routes] });
    });
  });
  return { gives: matches.length > 0, matches };
}
/* The carried pkg.protocol as a protocol source for entry extraction. */
export function carriedProtocolSource(pkg) {
  const p = pkg && pkg.protocol;
  if (!p || !(p.id || p.lines || p.linesText || p.drugs || p.sections) || !(p.lines || p.linesText || p.drugs || p.sections)) return null;
  return {
    title: String(p.title || ""), population: String(p.population || ""),
    lines: p.lines, linesText: p.linesText, drugs: p.drugs, sections: p.sections
  };
}
/* Canonical names of every drug a set of protocols doses (for filtering). */
export function protocolDosedDrugNames(sources) {
  const out = new Set();
  (Array.isArray(sources) ? sources : []).forEach((src) => {
    protocolDoseEntries(src).forEach((entry) => {
      entry.clauses.forEach((cl) => {
        drugCanonsOf(cl.text).forEach((d) => out.add(d));
        if (!drugCanonsOf(cl.text).length) {
          // A clause the lexicon cannot name (Succinyl Choline Chloride): keep the
          // head words before the dose figure so identity matching can find it.
          const head = cl.text.split(/\d/)[0].replace(/[:\-]+$/, "").trim();
          if (head && head.length >= 4 && head.length <= 60 && head.split(/\s+/).length <= 4) out.add(head);
        }
      });
    });
  });
  return [...out];
}
function mentionsDosedDrugWithDosing(text, dosedNames) {
  const t = String(text || "");
  if (!clauseHasDosing(t)) return false;
  return (dosedNames || []).some((d) => textMentionsDrug(t, d));
}
/* Drop general dosing/duration sentences for protocol-dosed drugs from a
 * source text, keeping everything else. Deterministic, so /explain and
 * /cite filter the same block to the same text. */
export function stripDosingFromText(text, dosedNames) {
  if (!dosedNames || !dosedNames.length) return String(text || "");
  const kept = splitSourceItems(String(text || "")).filter((item) => {
    if (/^exception for this case:/i.test(item.trim())) return true;
    return !mentionsDosedDrugWithDosing(item, dosedNames);
  });
  return kept.join(" ").replace(/\s+/g, " ").trim();
}
export const DOSING_FILTERED_PLACEHOLDER = "General dosing for a drug this protocol doses is not shown here; see the protocol reference.";
/* Monograph facts for a protocol-dosed drug: general dosage (and missed-dose
 * and dose-bearing admin/overdose) facts leave; contraindications,
 * interactions, renal/hepatic adjustment, pregnancy/lactation and monitoring
 * facts stay. */
const FREE_MONO_FIELDS = new Set(["contra", "interactions", "renal", "hepatic", "preg", "lact", "monitoring"]);
export function filterMonoFactsForProtocolDose(facts, protocolGives) {
  const list = Array.isArray(facts) ? facts : [];
  if (!protocolGives) return list.slice();
  return list.filter((f) => {
    const base = String((f && f.f) || "").split(".")[0].toLowerCase();
    if (FREE_MONO_FIELDS.has(base)) return true;
    if (base === "dosage" || base === "missed") return false;
    return !parseDoses(String((f && f.t) || "")).length && !parseDurations(String((f && f.t) || "")).length;
  });
}

/* ---------- /cite gate (Job V point 3) ----------
 * A statement's dose/duration for drug X, supported only by a monograph or
 * another condition's page, while the picked protocol gives a different
 * dose/duration for X of the same kind, is not plainly cited: status
 * conflict, shown source = the protocol line. The same dose in both cites
 * the protocol. Different kinds (loading vs maintenance, renal-adjusted,
 * paediatric, per-kg vs absolute) are never compared: verdict untouched. */
function pickedProtocolSourceIdxs(sources, opts) {
  const o = opts || {};
  const ids = new Set((o.pickedProtocolIds || []).map((x) => String(x || "")).filter(Boolean));
  if (o.carriedId) ids.add(String(o.carriedId));
  const titles = new Set((o.pickedTitles || []).map((x) => String(x || "").toLowerCase()).filter(Boolean));
  if (o.carriedTitle) titles.add(String(o.carriedTitle).toLowerCase());
  const out = [];
  (Array.isArray(sources) ? sources : []).forEach((s, i) => {
    if (!s || s.kind !== "protocol") return;
    if (s.protocolId && ids.has(String(s.protocolId))) { out.push(i + 1); return; }
    if (!s.protocolId && titles.has(String(s.title || "").toLowerCase())) out.push(i + 1);
    else if (!s.protocolId && !ids.size && !titles.size && o.requireExplicit === false) out.push(i + 1);
  });
  return out;
}
function statementDrugFigures(text, drug) {
  const doses = [], durations = [];
  splitClauses(text).forEach((cl) => {
    const fig = clauseFiguresForDrug(cl, drug, {});
    fig.doses.forEach((d) => doses.push(d));
    fig.durations.forEach((d) => durations.push(d));
  });
  return { doses, durations };
}
function compareFigures(stmtList, protoList, kindKey, rangeOfFn) {
  // Returns "same" | "conflict" | "incomparable" for one figure list.
  if (!stmtList.length || !protoList.length) return "incomparable";
  let comparable = false;
  for (const sd of stmtList) {
    const peers = protoList.filter((pd) => kindKey(pd) === kindKey(sd));
    if (!peers.length) continue;
    comparable = true;
    const useFreq = sd.freq != null && peers.some((pd) => pd.freq != null);
    const sRange = rangeOfFn(sd, useFreq);
    const contained = peers.some((pd) => containsRange(rangeOfFn(pd, useFreq && pd.freq != null), sRange)
      || (pd.minOnly && sRange.lo >= pd.lo - 1e-9 && (sd.minOnly ? true : sRange.hi > pd.lo)));
    // minOnly container: a figure at or after the stated minimum agrees.
    const sameMin = peers.some((pd) => pd.minOnly && sRange.lo >= pd.lo - 1e-9);
    if (!contained && !sameMin) return "conflict";
  }
  return comparable ? "same" : "incomparable";
}
function normForQuote(s) {
  return String(s || "").toLowerCase().replace(/\s+/g, " ").trim().replace(/[.;,\s]+$/, "");
}
function quoteForHit(sourceText, line) {
  const src = normForQuote(sourceText);
  if (src.includes(normForQuote(line))) return line;
  const clauses = splitClauses(line);
  for (const cl of clauses) { if (cl.length >= 8 && src.includes(normForQuote(cl))) return cl; }
  return line;
}
function pickHit(hits, srcs) {
  if (!hits.length) return null;
  for (const h of hits) {
    const q = quoteForHit((srcs[h.idx - 1] || {}).text || "", h.line);
    if (q !== h.line || normForQuote((srcs[h.idx - 1] || {}).text || "").includes(normForQuote(h.line))) return { idx: h.idx, line: q };
  }
  const h = hits[0];
  return { idx: h.idx, line: quoteForHit((srcs[h.idx - 1] || {}).text || "", h.line) };
}
export function applyProtocolDoseGate(units, verdicts, sources, opts) {
  const srcs = Array.isArray(sources) ? sources : [];
  const vs = Array.isArray(verdicts) ? verdicts.slice() : [];
  const protoIdxs = pickedProtocolSourceIdxs(srcs, opts);
  if (!protoIdxs.length) return vs;
  const protoSet = new Set(protoIdxs);
  const protoSources = protoIdxs.map((i) => srcs[i - 1]);
  const entriesByIdx = new Map();
  protoIdxs.forEach((idx) => entriesByIdx.set(idx, protocolDoseEntries(srcs[idx - 1])));
  const allEntries = [];
  protoIdxs.forEach((idx) => (entriesByIdx.get(idx) || []).forEach((e) => allEntries.push({ idx, entry: e })));
  (Array.isArray(units) ? units : []).forEach((u, i) => {
    const v = vs[i];
    if (!v || (v.status !== "cited" && v.status !== "partial")) return;
    const pool = (Array.isArray(v.sources) && v.sources.length) ? v.sources : (v.source >= 1 ? [{ source: v.source, quote: v.quote }] : []);
    if (!pool.length) return;
    // Supported by the picked protocol itself: plainly cited, nothing to do.
    if (pool.some((c) => c && protoSet.has(c.source))) return;
    const text = (u && (u.checkText || u.text)) || "";
    const stmtDrugs = drugCanonsOf(text);
    if (!stmtDrugs.length) return;
    let conflictHit = null, sameHit = null;
    for (const drug of stmtDrugs) {
      const fig = statementDrugFigures(text, drug);
      if (!fig.doses.length && !fig.durations.length) continue;
      const protoDoses = [], protoDurs = [];
      const doseHits = [], durHits = [];
      allEntries.forEach(({ idx, entry }) => {
        const hits = entryMatchesForDrug(entry, drug);
        hits.forEach((c) => {
          // Quote the dose-bearing clause, not the whole line: a multi-sentence
          // line cannot be located by extractQuotePassage on the sheet.
          if (c.doses.length) { c.doses.forEach((d) => protoDoses.push(d)); doseHits.push({ idx, line: c.text }); }
          if (c.durations.length) { c.durations.forEach((d) => protoDurs.push(d)); durHits.push({ idx, line: c.text }); }
        });
      });
      if (!protoDoses.length && !protoDurs.length) continue;
      const doseCmp = compareFigures(fig.doses, protoDoses, doseKindKey, (d, useFreq) => rangeOf(d, useFreq));
      if (doseCmp === "conflict") { conflictHit = pickHit(doseHits, srcs) || pickHit(durHits, srcs); break; }
      const durCmp = compareFigures(fig.durations, protoDurs, durKindKey, (d) => ({ lo: d.lo, hi: d.minOnly ? Infinity : d.hi }));
      if (durCmp === "conflict") { conflictHit = pickHit(durHits, srcs) || pickHit(doseHits, srcs); break; }
      if ((doseCmp === "same" || durCmp === "same") && !sameHit) sameHit = pickHit(doseHits, srcs) || pickHit(durHits, srcs);
    }
    if (conflictHit) {
      vs[i] = { status: "conflict", source: conflictHit.idx, quote: conflictHit.line, sources: [{ source: conflictHit.idx, quote: conflictHit.line, status: "contradicted" }] };
    } else if (sameHit) {
      vs[i] = { status: "cited", source: sameHit.idx, quote: sameHit.line, sources: [{ source: sameHit.idx, quote: sameHit.line, status: "cited" }] };
    }
  });
  return vs;
}
/* ---------- /cite gate (Job Y point 4) ----------
 * A statement that gives a dose of a drug whose safety in this patient the
 * answer itself says is not covered, or whose loaded lactation/pregnancy
 * line says not to use it, keeps its citation but gains warn with that line
 * as the reason. "Do not give X" sentences are never warned. */
const NOT_COVERED_RE = /\b(?:do|does|did)\s+not\s+cover\b|\bnot\s+covered\s+by\b|\bno\s+(?:source|sources)\s+(?:covers?|states?|gives?|mention)\b|\bnot\s+in\s+our\s+sources?\b|\bsources?\s+(?:do|does)\s+not\s+(?:cover|state|say)\b|\bno\s+information\s+(?:on|about)\b|\bsafety\b[^.]{0,40}\bnot\s+(?:covered|stated)\b/i;
const STATE_NOT_USE_RE = /\bnot\s+to\s+breastfeed\b|\bmust\s+not\b|\bcontraindicated\b|\bdo\s+not\s+use\b|\bnot\s+recommended\b|\bavoid\b|\binstruct\s+women\s+not\b/i;
const PROHIBITION_RE = /\b(?:do\s+not|don't|must\s+not|never|avoid|withhold)\b[^.]{0,40}\b(?:give|use|offer|prescribe|administer|be\s+given)\b|\bnot\s+to\s+be\s+given\b|\bshould\s+not\s+be\s+given\b/i;
function sourceDrugNames(src) {
  const out = [];
  const add = (n) => { const s = String(n || "").trim(); if (s && out.indexOf(s) < 0) out.push(s); };
  if (src && src.drugName) add(src.drugName);
  const title = String((src && src.title) || "");
  const mt = /^(.+?)\s+monograph\b/i.exec(title);
  if (mt) add(mt[1]);
  try { drugCanonsOf(title).forEach(add); } catch (e) {}
  return out;
}
export function applyNotCoveredDoseGate(units, verdicts, sources, opts) {
  const o = opts || {};
  const vs = Array.isArray(verdicts) ? verdicts.slice() : [];
  const list = Array.isArray(units) ? units : [];
  const flagged = new Map(); // canon lower -> reason line
  const flag = (drug, reason) => {
    const k = String(drug || "").toLowerCase().trim();
    if (!k || flagged.has(k)) return;
    flagged.set(k, String(reason || "").replace(/\s+/g, " ").trim().slice(0, 500));
  };
  list.forEach((u) => {
    const text = (u && (u.checkText || u.text)) || "";
    if (!NOT_COVERED_RE.test(text)) return;
    try { drugCanonsOf(text).forEach((d) => flag(d, text)); } catch (e) {}
  });
  let mods = Array.isArray(o.modifiers) ? o.modifiers : null;
  if (!mods) { try { mods = patientModifiers(o.question || "", o.patientCase); } catch (e) { mods = []; } }
  const kinds = new Set((mods || []).map((m) => m && m.kind));
  if (kinds.has("breastfeeding") || kinds.has("pregnancy")) {
    (Array.isArray(sources) ? sources : []).forEach((src) => {
      const drugs = sourceDrugNames(src);
      if (!drugs.length) return;
      splitSourceItems(String((src && src.text) || "")).forEach((item) => {
        const low = item.toLowerCase();
        const isLact = kinds.has("breastfeeding") && /\b(?:lact|breastfeed)/.test(low);
        const isPreg = kinds.has("pregnancy") && /\b(?:preg|pregnan)/.test(low);
        if ((!isLact && !isPreg) || !STATE_NOT_USE_RE.test(item)) return;
        drugs.forEach((d) => flag(d, item));
      });
    });
  }
  if (!flagged.size) return vs;
  list.forEach((u, i) => {
    const v = vs[i];
    if (!v || (v.status !== "cited" && v.status !== "partial")) return;
    const text = (u && (u.checkText || u.text)) || "";
    if (!text || PROHIBITION_RE.test(text)) return;
    for (const [drug, reason] of flagged) {
      if (!textMentionsDrug(text, drug)) continue;
      const fig = statementDrugFigures(text, drug);
      if (fig.doses.length) { vs[i] = Object.assign({}, v, { warn: true, warnReason: reason }); break; }
    }
  });
  return vs;
}
export { pickedProtocolSourceIdxs, doseKindKey as _doseKindKeyForTest };


