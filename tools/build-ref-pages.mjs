#!/usr/bin/env node
/* tools/build-ref-pages.mjs — build-time generator for public SEO reference data.
 *
 * Reads StewardMD's existing clinical metadata:
 *   1. All calculators from calculators.js + calculators-ext.js + calculators-how.js
 *   2. Top 200 most-used drugs chosen by NLEM 2022 membership (data/india/nlem2022.json),
 *      enriched with concise teaser fields from data/offline-clinical.json.gz +
 *      data/clinical-supplement.json.gz (NO full monographs, NO dosage tables, NO PK/SE dumps)
 *   3. State-level antibiogram top-line resistance figures from kb/antibiogram/antibiogram.json
 *      computed with antibiogram-rules.js (NO full organism-by-antibiotic tables)
 *
 * Emits functions/_ref_data.js for the Cloudflare Pages Function renderer (/ref/*) and
 * dynamic sitemap.xml when env SEO_PAGES_ON === "1".
 *
 * Usage:
 *   node tools/build-ref-pages.mjs           # writes functions/_ref_data.js
 *   node tools/build-ref-pages.mjs --check   # exits non-zero if functions/_ref_data.js is stale
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_PATH = join(ROOT, "functions", "_ref_data.js");
const CHECK_MODE = process.argv.includes("--check");

const CALC_LAST_REVIEWED = "2026-12-09";
const DRUG_LIMIT = 200;

/* ---------------------------------------------------------------- helpers --- */
export function stripDashes(s) {
  return String(s == null ? "" : s)
    .replace(/\s*\u2014\s*/g, " - ")
    .replace(/\u2013/g, "-");
}

export function cleanText(s) {
  return stripDashes(String(s == null ? "" : s))
    .replace(/<\/?[a-zA-Z][^<>]*>/g, " ")   // real tags only: "Albumin <30 g/L ... INR >1.5" must survive
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function capParagraph(text, maxChars = 380) {
  const t = cleanText(text);
  if (t.length <= maxChars) return t;
  const slice = t.slice(0, maxChars);
  const lastPeriod = Math.max(slice.lastIndexOf(". "), slice.lastIndexOf("; "));
  if (lastPeriod > maxChars * 0.55) return slice.slice(0, lastPeriod + 1).trim();
  const lastSpace = slice.lastIndexOf(" ");
  return (lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trim() + "...";
}

function normDrugKey(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9+]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function slugify(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isoDatePrefix(s, fallback) {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(s || ""));
  if (m) return m[1];
  const ym = /^(\d{4})-(\d{2})$/.exec(String(s || ""));
  if (ym) return `${ym[1]}-${ym[2]}-01`;
  const y = /^(\d{4})$/.exec(String(s || ""));
  if (y) return `${y[1]}-12-31`;
  return fallback;
}

/* --------------------------------------------------------- 1. Calculators --- */
function loadCalculators() {
  const req = createRequire(import.meta.url);
  globalThis.window = globalThis.window || {};
  globalThis.localStorage = globalThis.localStorage || { getItem() { return null; }, setItem() {}, removeItem() {} };
  globalThis.document = globalThis.document || {
    addEventListener() {},
    getElementById() { return null; },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    createElement() { return { style: {}, setAttribute() {}, appendChild() {} }; },
    head: { appendChild() {} },
    body: { appendChild() {}, classList: { add() {}, remove() {}, contains() { return false; } } },
  };
  req(join(ROOT, "calculators.js"));
  req(join(ROOT, "calculators-ext.js"));
  req(join(ROOT, "calculators-how.js"));

  const calcs = globalThis.window.MEDCALC._calcs || [];
  const howMap = globalThis.window.MEDCALC_HOW || {};
  const seen = new Set();
  const out = [];

  for (const c of calcs) {
    if (!c || !c.id || seen.has(c.id)) continue;
    seen.add(c.id);

    const inputMap = {};
    const inputLabels = [];
    for (const inp of c.inputs || []) {
      if (!inp) continue;
      const lbl = cleanText(inp.label || inp.id);
      if (inp.id) inputMap[inp.id] = lbl;
      inputLabels.push(inp.unit ? `${lbl} (${cleanText(inp.unit)})` : lbl);
    }

    const h = howMap[c.id];
    const formulaSteps = [];
    if (h && Array.isArray(h.t)) {
      for (const st of h.t) {
        if (!st || st.k === "r" || !st.e) continue;
        // Skip trivial fallback assignments like "{x} or 0"
        if (/^\{[a-z0-9_]+\}\s+or\s+\d+$/i.test(st.e.trim())) continue;
        // Skip pure condition checks with no arithmetic unless short
        if (st.k === "c" && !/[+\-*/×÷^≥≤<>]/.test(st.e)) continue;
        let expr = cleanText(st.e)
          .replace(/\{([a-z0-9_]+)\}/gi, (_, k) => inputMap[k] || k)
          .replace(/\[([a-z0-9_]+)\]/gi, (_, k) => k);
        // Only real formulas belong on a public page: drop point increments ("s = s + 1"), constant
        // seeds, message strings and branch checks, which read as noise out of context.
        if (st.k !== "s" || !st.n || expr === st.n) continue;
        if (st.o === "+" || /[“”"]/.test(expr) || /^[-+]?\d+(\.\d+)?$/.test(expr.trim())) continue;
        if (new RegExp("^" + st.n + "\\s*[+−-]\\s*").test(expr.trim())) continue;
        if (!/[A-Za-z]/.test(expr.replace(new RegExp("\\b" + st.n + "\\b", "g"), ""))) continue;
        formulaSteps.push(`${st.n} = ${expr}`);
      }
    }

    const conciseFormula = formulaSteps.length
      ? formulaSteps.slice(-4).join("; ")
      : `Points score across ${inputLabels.length} clinical input${inputLabels.length === 1 ? "" : "s"}: ${inputLabels.slice(0, 8).join(", ")}${inputLabels.length > 8 ? ", and additional criteria" : ""}.`;

    const desc = cleanText(c.desc || "");
    const rem = inputLabels.length - 6;
    const inputsText = inputLabels.length
      ? `Evaluates ${inputLabels.slice(0, 6).join(", ")}${rem > 0 ? `, plus ${rem} more parameter${rem === 1 ? "" : "s"}` : ""}.`
      : "";
    const summary = capParagraph(
      desc ? (inputsText ? `${desc} ${inputsText}` : desc) : `${cleanText(c.title)} (${cleanText(c.cat)}). ${inputsText}`,
      420
    );

    out.push({
      id: c.id,
      cat: cleanText(c.cat || "Clinical"),
      title: cleanText(c.title || c.id),
      summary,
      formula: capParagraph(conciseFormula, 420),
      inputs: inputLabels.slice(0, 12),
      citation: cleanText(c.ref || "Published clinical scoring reference."),
      lastReviewed: CALC_LAST_REVIEWED,
    });
  }

  out.sort((a, b) => a.id.localeCompare(b.id));
  return out;
}

/* --------------------------------------------------------------- 2. Drugs --- */
function loadWardFormularySet() {
  const req = createRequire(import.meta.url);
  globalThis.window = globalThis.window || {};
  req(join(ROOT, "drugs.js"));
  const list = (globalThis.window.MEDDRUGS && globalThis.window.MEDDRUGS._list) || [];
  const set = new Set();
  for (const d of list) {
    if (d && d.generic) set.add(normDrugKey(d.generic));
  }
  return set;
}

function loadDrugs() {
  const req = createRequire(import.meta.url);
  globalThis.window = globalThis.window || {};
  req(join(ROOT, "data", "clinical-index.js"));
  const idx = globalThis.window.SMD_CLINICAL_INDEX;

  const off = JSON.parse(gunzipSync(readFileSync(join(ROOT, "data", "offline-clinical.json.gz"))).toString("utf8"));
  const sup = JSON.parse(gunzipSync(readFileSync(join(ROOT, "data", "clinical-supplement.json.gz"))).toString("utf8"));
  const nlem = JSON.parse(readFileSync(join(ROOT, "data", "india", "nlem2022.json"), "utf8"));
  const wardSet = loadWardFormularySet();

  const offDate = isoDatePrefix(off.generated, "2026-09-21");
  const supDate = isoDatePrefix(sup.generated, "2026-10-20");
  const nlemDate = isoDatePrefix(nlem.generated, "2026-09-30");

  const structByNorm = new Map();
  for (const [k, v] of Object.entries(off.struct || {})) {
    structByNorm.set(normDrugKey(k), { key: k, gold: JSON.parse(v.gold), reviewed: offDate });
  }
  for (const [k, v] of Object.entries(sup.struct || {})) {
    const nk = normDrugKey(k);
    if (!structByNorm.has(nk)) {
      structByNorm.set(nk, { key: k, gold: typeof v.gold === "string" ? JSON.parse(v.gold) : v, reviewed: supDate });
    }
  }
  for (const r of idx.all()) {
    if (r.d) continue;
    const hit = structByNorm.get(normDrugKey(r.n));
    if (hit && Array.isArray(r.a)) {
      for (const al of r.a) {
        const na = normDrugKey(al);
        if (na && !structByNorm.has(na)) structByNorm.set(na, hit);
      }
    }
  }

  const extraAliases = {
    "acetylsalicylic acid": "aspirin",
    "5 aminosalicylic acid": "mesalamine",
    "5 fluorouracil": "fluorouracil",
    "6 mercaptopurine": "mercaptopurine",
    "amoxicillin": "amoxycillin",
    "ascorbic acid": "vitamin c",
    "benzylpenicillin": "penicillin g",
    "cholecalciferol": "vitamin d3",
    "ergocalciferol": "vitamin d2",
    "phytomenadione": "vitamin k",
    "pyridoxine": "vitamin b6",
    "riboflavin": "vitamin b2",
    "thiamine": "vitamin b1",
    "cyanocobalamin": "vitamin b12",
    "folic acid": "folate",
  };

  const candidates = [];
  const seenSlugs = new Set();
  const LEVEL_NAMES = { P: "Primary", S: "Secondary", T: "Tertiary" };

  for (const m of nlem.medicines || []) {
    const keys = [normDrugKey(m.key), normDrugKey(m.name)];
    if (m.components && m.components.length === 1) keys.push(normDrugKey(m.components[0]));
    let hit = null;
    for (const k of keys) {
      if (structByNorm.has(k)) { hit = structByNorm.get(k); break; }
      if (extraAliases[k] && structByNorm.has(extraAliases[k])) { hit = structByNorm.get(extraAliases[k]); break; }
    }
    if (!hit) continue;

    const g = hit.gold || {};
    const adultQuick = Array.isArray(g.quick) ? g.quick.find((q) => /adult dose/i.test(String(q[0] || ""))) : null;
    const rawDose = adultQuick ? adultQuick[1] : "";
    if (!g.summary || !rawDose) continue;

    const slug = slugify(hit.key);
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);

    const lv = Array.isArray(m.levels) ? m.levels : [];
    const inWard = wardSet.has(normDrugKey(hit.key)) || wardSet.has(normDrugKey(m.name));
    const hasRefs = Array.isArray(g.refs) && g.refs.length > 0;
    const score = (lv.includes("P") ? 100 : 0) + (lv.includes("S") ? 30 : 0) + (lv.includes("T") ? 10 : 0) + (inWard ? 5 : 0) + (hasRefs ? 2 : 0);

    const refs = (Array.isArray(g.refs) ? g.refs : [])
      .slice(0, 2)
      .map((r) => cleanText(Array.isArray(r) ? r[0] : r))
      .filter(Boolean);
    refs.push("National List of Essential Medicines (NLEM 2022), Ministry of Health and Family Welfare, Government of India");

    const levelLabels = lv.map((x) => LEVEL_NAMES[x] || x).filter(Boolean);
    const nlemBadge = levelLabels.length ? `NLEM 2022 (${levelLabels.join(", ")})` : "NLEM 2022";
    const reviewed = hit.reviewed > nlemDate ? hit.reviewed : nlemDate;

    candidates.push({
      score,
      slug,
      name: cleanText(g.generic || hit.key),
      cls: cleanText(g.cls || "Essential medicine"),
      nlem: nlemBadge,
      summary: capParagraph(g.summary, 420),
      adultDose: capParagraph(rawDose, 240),
      citation: refs.join("; "),
      lastReviewed: reviewed,
    });
  }

  candidates.sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug));
  return candidates.slice(0, DRUG_LIMIT).map(({ score, ...rest }) => rest).sort((a, b) => a.slug.localeCompare(b.slug));
}

/* --------------------------------------------------------- 3. Antibiogram --- */
function loadAntibiogramStates() {
  const req = createRequire(import.meta.url);
  const R = req(join(ROOT, "antibiogram-rules.js"));
  const abg = JSON.parse(readFileSync(join(ROOT, "kb", "antibiogram", "antibiogram.json"), "utf8"));
  const ACT = { k: "keep", i: "intrinsic", h: "hide", x: "suppress", c: "caution" };
  const REGION_LABEL = {
    north: "North India",
    south: "South India",
    east: "East and North-East India",
    west: "West and Central India",
  };

  const srcs = (abg.sources || []).map((s) => {
    const e = String(s.end || `${s.year}-12`);
    return Object.assign({}, s, { ord: +e.slice(0, 4) + (+e.slice(5, 7) - 1) / 12 });
  });
  const latestByInst = {};
  for (const s of srcs) {
    if (!latestByInst[s.inst] || s.ord > latestByInst[s.inst].ord) latestByInst[s.inst] = s;
  }
  for (const s of srcs) s.latest = latestByInst[s.inst] === s;

  const rows = (abg.rows || []).map((r) => {
    const cells = {};
    for (const d of Object.keys(r[6] || {})) {
      const c = r[6][d];
      cells[d] = typeof c === "number"
        ? { s: c, act: "keep", nt: null }
        : { s: c[0], act: ACT[c[1]], nt: c[2] == null ? null : c[2] };
    }
    return {
      src: srcs[r[0]],
      spec: r[1],
      set: r[2],
      org: r[3],
      pheno: r[4],
      n: r[5],
      cells,
      flags: r[7] || [],
      derived: !!r[8],
    };
  }).filter((r) =>
    !r.pheno &&
    r.n >= 30 &&
    !r.flags.includes("clinical") &&
    r.src &&
    r.src.usable > 0 &&
    r.src.region !== "national" &&
    Object.values(r.cells).some((c) => c.act === "keep")
  );

  const states = [...new Set(srcs.filter((s) => s.state && s.region !== "national").map((s) => s.state))].sort();
  const out = [];

  for (const state of states) {
    const stRows = rows.filter((r) => r.src.state === state && r.src.latest);
    const instRows = stRows.filter((r) => r.src.kind === "institution" && !r.src.focus);
    const netRows = stRows.filter((r) => r.src.kind === "network" && !r.src.focus && !/district/i.test(r.src.name || ""));
    const useRows = instRows.length ? instRows : (netRows.length ? netRows : stRows);
    if (!useRows.length) continue;

    const byOrg = {};
    for (const r of useRows) {
      if (!byOrg[r.org]) byOrg[r.org] = {};
      const prev = byOrg[r.org][r.src.id];
      const rank = (x) =>
        (x.spec === "all" && x.set === "all" ? 0 : x.spec === "all" ? 1 : x.spec === "blood" ? 2 : x.spec === "urine" ? 3 : 4) +
        (x.derived ? 0.5 : 0);
      if (!prev || rank(r) < rank(prev)) byOrg[r.org][r.src.id] = r;
    }

    const orgCells = {};
    const orgSourceIds = {};
    for (const [org, map] of Object.entries(byOrg)) {
      const g = Object.values(map);
      const pooled = R.pool(g.map((r) => ({ src: r.src.id, inst: r.src.inst, year: r.src.ord, n: r.n, cells: r.cells })));
      const d = {};
      for (const [k, p] of Object.entries(pooled)) d[k] = { s: p.s, n: p.n, k: p.k };
      orgCells[org] = d;
      orgSourceIds[org] = g.map((r) => r.src);
    }

    const phenos = R.phenoRates(orgCells);
    if (!phenos.length) continue;

    // Collect only sources that actually backed at least one headline phenotype figure
    const usedSrcMap = new Map();
    for (const p of phenos) {
      for (const src of orgSourceIds[p.org] || []) usedSrcMap.set(src.id, src);
    }
    const usedSrcs = [...usedSrcMap.values()].sort((a, b) => b.ord - a.ord || a.id.localeCompare(b.id));
    if (!usedSrcs.length) continue;

    const region = REGION_LABEL[usedSrcs[0].region] || "India";
    const srcNames = usedSrcs.map((s) => cleanText(s.short || s.name));
    const periods = [...new Set(usedSrcs.map((s) => cleanText(s.period || String(s.year))))];
    const totalIsolates = usedSrcs.reduce((acc, s) => acc + (Number(s.isolates) || 0), 0);

    const summary = capParagraph(
      `Top-line antimicrobial resistance summary for ${state} (${region}), drawn from ${srcNames.join(", ")} (${periods.join("; ")}` +
      `${totalIsolates > 0 ? `; ${totalIsolates.toLocaleString("en-US")} isolates reported across contributing surveillance datasets` : ""}). ` +
      `Only high-level resistance indicators are previewed here; full specimen-stratified susceptibility matrices and empiric regimen rankings are available in the StewardMD app.`,
      480
    );

    const figures = phenos.slice(0, 8).map((p) => ({
      label: cleanText(p.label),
      resistancePct: p.pct,
      isolates: p.n || null,
      basis: cleanText(p.basis),
    }));

    const citations = usedSrcs.slice(0, 4).map((s) => cleanText(s.citation || `${s.name} (${s.period || s.year})`).replace(/\.+$/, ""));
    const lastReviewed = isoDatePrefix(usedSrcs[0].end || String(usedSrcs[0].year), "2025-12-01");

    out.push({
      slug: slugify(state),
      state: cleanText(state),
      region,
      summary,
      figures,
      citation: citations.join("; "),
      lastReviewed,
    });
  }

  out.sort((a, b) => a.slug.localeCompare(b.slug));
  return out;
}

/* ------------------------------------------------------------------ build --- */
export function buildRefData() {
  const calculators = loadCalculators();
  const drugs = loadDrugs();
  const antibiogram = loadAntibiogramStates();
  return { calculators, drugs, antibiogram };
}

export function formatModule(data) {
  const toMap = (arr, keyField) => {
    const m = {};
    for (const item of arr) m[item[keyField]] = item;
    return m;
  };
  const payload = {
    calculators: toMap(data.calculators, "id"),
    drugs: toMap(data.drugs, "slug"),
    antibiogram: toMap(data.antibiogram, "slug"),
  };
  const source =
    `/* functions/_ref_data.js - GENERATED by tools/build-ref-pages.mjs. Do not edit by hand.\n` +
    ` * Limited teaser metadata only (no full monographs, no full antibiogram matrices, no question bank). */\n` +
    `export const REF_CALCULATORS = ${JSON.stringify(payload.calculators)};\n` +
    `export const REF_DRUGS = ${JSON.stringify(payload.drugs)};\n` +
    `export const REF_ANTIBIOGRAM = ${JSON.stringify(payload.antibiogram)};\n` +
    `export const REF_COUNTS = { calculators: ${data.calculators.length}, drugs: ${data.drugs.length}, antibiogram: ${data.antibiogram.length} };\n`;

  if (/\u2014|\u2013/.test(source)) {
    throw new Error("Generated reference data contains forbidden em-dash or en-dash");
  }
  return source;
}

function main() {
  const data = buildRefData();
  const content = formatModule(data);

  if (CHECK_MODE) {
    if (!existsSync(OUT_PATH)) {
      console.error(`Missing ${OUT_PATH}. Run: node tools/build-ref-pages.mjs`);
      process.exit(1);
    }
    const current = readFileSync(OUT_PATH, "utf8");
    if (current !== content) {
      console.error(`Stale ${OUT_PATH}. Run: node tools/build-ref-pages.mjs`);
      process.exit(1);
    }
    console.log(`build-ref-pages: OK (${data.calculators.length} calculators, ${data.drugs.length} drugs, ${data.antibiogram.length} antibiogram states)`);
    return;
  }

  writeFileSync(OUT_PATH, content, "utf8");
  console.log(`Wrote ${OUT_PATH} (${(Buffer.byteLength(content, "utf8") / 1024).toFixed(1)} KB): ${data.calculators.length} calculators, ${data.drugs.length} drugs, ${data.antibiogram.length} antibiogram states`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main();
}
