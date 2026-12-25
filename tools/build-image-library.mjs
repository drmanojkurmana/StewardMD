/* build-image-library.mjs - ONE central image bank index for the Image Library.
 * Reads every captioned image source in the app (no hand copying, no image files
 * duplicated) and writes a compact per-system index:
 *   kb/dist/imglib/index.json    { v, total, systems: [{slug,name,count,sample}] }
 *   kb/dist/imglib/<slug>.json   { v, system, name, items: [entry, ...] }
 * Entry: { s src, t title, c caption, a alt, ar, k kind, o origin, f from,
 *          ri ref id, rn ref name, cr credit, li licence, lk link kind }
 * Caption rule: caption, else alt, else title/finding text. Never invented.
 * Run: node tools/build-image-library.mjs [--out <dir>] [--quiet]
 * Pure helpers are exported for test/image-library.test.mjs. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { placement } from "../kb/tools/kb-placement.mjs";
import ATTRIB from "../smd-attrib.js";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export function slugify(name) {
  return String(name || "other").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "other";
}
export function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
export function captionOf(o) {
  // specialty media keep captions per language ({en, hi}); String() of that object was "[object Object]"
  return clean(typeof o.caption === "object" ? (o.caption && o.caption.en) : o.caption) || clean(typeof o.alt === "object" ? (o.alt && o.alt.en) : o.alt) ||
    clean(o.finding) || clean(o.title) || clean(o.dx) || clean(o.name) || "";
}
export function kindOf(text, fallback) {
  const t = String(text || "").toLowerCase();
  if (/\becg\b|electrocardiogram/.test(t)) return "ECG";
  if (/\boct\b|optical coherence/.test(t)) return "OCT";
  if (/fundus|retinal photograph/.test(t)) return "Fundus";
  if (/x-ray|xray|radiograph|chest film/.test(t)) return "X-ray";
  if (/\bct\b|computed tomography/.test(t)) return "CT";
  if (/\bmri\b|magnetic resonance/.test(t)) return "MRI";
  if (/ultrasound|sonograph|echocardiogram|\becho\b/.test(t)) return "Ultrasound";
  if (/histolog|biopsy|microscop/.test(t)) return "Histology";
  if (/slit lamp|slit-lamp/.test(t)) return "Slit lamp";
  return fallback || "Illustration";
}
/* Commons descriptions: drop the gallery cross-links some uploaders append ("Related images: Low mag. High mag.")
 * and the space wiki markup leaves before punctuation. Wording is otherwise the uploader's. */
export function tidyCommonsCaption(s) {
  return clean(s).replace(/\s*\bRelated images?\b[\s\S]*$/i, "").replace(/\s+([.,;:])/g, "$1").trim();
}
/* A Commons file name is the title unless it is mostly codes ("Dsrct1", "Dabska histo2"); then the opening words
 * of the uploader's caption stand in, cut at a sentence or clause end. */
export function commonsTitle(title, caption) {
  const t = clean(title), words = t.split(/[\s,]+/).filter((w) => /^[A-Za-z][A-Za-z'-]{2,}$/.test(w));
  if (words.length >= 2) return t;
  const c = clean(caption).replace(/^(this|the) (image|picture|photo|micrograph) (shows|is)\s+/i, "");
  const first = c.split(/(?<=[a-z)])\.\s|;\s/)[0];
  const cut = first.length <= 70 ? first : first.slice(0, 70).replace(/[\s,]+\S*$/, "");
  return (cut.charAt(0).toUpperCase() + cut.slice(1)).replace(/[.,;:]$/, "") || t;
}
/* Commons thumbnails come from upload. or thumb.wikimedia.org; the API adds utm tracking parameters, dropped here. */
export function commonsSrc(src) {
  const u = String(src || "");
  return /^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(u) ? u.replace(/\?.*$/, "") : "";
}
export function originOf(text) {
  const t = String(text || "");
  if (/wikimedia|commons\.wikimedia|upload\.wikimedia/i.test(t)) return "commons";
  if (/stewardmd|maik/i.test(t)) return "stewardmd";
  return "other";
}
/* Licence attribution carried in caption text (licattr 2026-12-12): thousands of Library and Lessons captions end
 * with the credit ("... . Image: Nephron, CC BY-SA 3.0, Wikimedia Commons.") but the builder wrote cr:"" li:"".
 * parseAttribution reads the author and licence back out of that tail; it never invents either. Shapes seen in the
 * real corpus: "Image: A, B., CC BY 2.0, Wikimedia Commons." (authors may contain commas), a bare final sentence
 * "Masryyy, CC BY-SA 4.0.", "Illustration: StewardMD original.", "[Credit: X]" and "[Credit: X / Wikimedia Commons]",
 * and "Public-domain micrograph, Wikimedia Commons." (licence with no author). A truncated tail ("Image: Perk")
 * yields nothing rather than a guessed half-credit. */
const LICENCE_RE = /CC\s*-?\s*BY(?:\s*-\s*(?:SA|NC|ND|NC\s*-\s*SA|NC\s*-\s*ND))?(?:\s*\d(?:\.\d)?)?|CC0(?:\s*\/\s*PD)?|Public[-\s]domain|GFDL(?:\s*\d(?:\.\d)?)?/i;
export function normLicence(s) {
  let t = clean(s).replace(/\s+/g, " ").replace(/CC\s*-\s*BY/gi, "CC BY").replace(/CC\s+BY/gi, "CC BY");
  t = t.replace(/\s*-\s*(SA|NC|ND)\b/gi, "-$1").replace(/(\bCC0)\s*\/\s*PD/gi, "$1/PD");
  return /^public/i.test(t) ? "Public domain" : t;
}
function licenceIn(text) {
  const m = LICENCE_RE.exec(String(text || ""));
  return m ? normLicence(m[0]) : "";
}
/* { cr, li } parsed from one caption string. Author comes only from the final sentence (the credit tail),
 * never from the clinical description that precedes it. */
export function parseAttribution(text) {
  const t = clean(text);
  if (!t) return { cr: "", li: "" };
  if (/StewardMD original\.?\s*$/i.test(t)) return { cr: "StewardMD", li: "StewardMD original" };
  const bracket = /\[Credit:\s*([^\]]+)\]\s*\.?\s*$/i.exec(t);
  if (bracket) {
    const inside = clean(bracket[1].replace(/\s*\/\s*Wikimedia Commons\s*$/i, ""));
    return { cr: inside, li: licenceIn(inside) };
  }
  /* Credit tail: from the last "Image:"-style label when there is one (author names carry their own periods,
   * "Dr. Varun Babu"), else the final sentence (the bare "Masryyy, CC BY-SA 4.0." shape). */
  let seg0 = "", labelEnd = -1;
  for (const lm of t.matchAll(/(?:Image|Illustration|Photo|Figure|Diagram|Source|Credit)\s*:\s*/gi)) labelEnd = lm.index + lm[0].length;
  if (labelEnd >= 0) seg0 = t.slice(labelEnd);
  else { const cut = t.lastIndexOf(". "); seg0 = cut >= 0 ? t.slice(cut + 2) : t; }
  const m = LICENCE_RE.exec(seg0);
  if (m) {
    const before = clean(seg0.slice(0, m.index).replace(/[\s,;.]+$/, ""));
    const cr = before && before.length <= 160 && !/^(micrograph|image|photograph|illustration|picture)$/i.test(before) ? before : "";
    return { cr, li: normLicence(m[0]) };
  }
  return { cr: "", li: licenceIn(t) };
}
/* Structured fields win (author, licence, credit, sourceUrl on KB figures); the caption tail fills whichever
 * piece is missing, then the alt text. u is the Commons file page when sourceUrl gives one, else "". */
export function attributionOf(o) {
  const src = o || {};
  const txt = (v) => clean(typeof v === "object" && v !== null ? v.en : v);
  let cr = clean(src.author) || clean(src.credit) || clean(src.attribution) || "";
  let li = clean(src.licence) || clean(src.license) || licenceIn(src.credit) || licenceIn(src.attribution) || "";
  if (!cr || !li) { const p = parseAttribution(txt(src.caption)); cr = cr || p.cr; li = li || p.li; }
  if (!cr || !li) { const p = parseAttribution(txt(src.alt)); cr = cr || p.cr; li = li || p.li; }
  const u = /^https:\/\/commons\.wikimedia\.org\//.test(String(src.sourceUrl || "")) ? clean(src.sourceUrl) : "";
  return { cr, li, u };
}
/* Every built item still carrying no licence, by source. Written to docs/image-library-licence-gaps.md by the CLI
 * so an undetermined licence stays visible instead of being silently shipped empty (licattr 2026-12-12). */
export function licenceGaps(data) {
  const rows = [], counts = {};
  for (const slug of Object.keys((data && data.bySystem) || {})) for (const e of data.bySystem[slug]) {
    if (e.li) continue;
    rows.push({ f: e.f, s: e.s, t: e.t, rn: e.rn || "", ri: e.ri || "", cr: e.cr || "" });
    counts[e.f] = (counts[e.f] || 0) + 1;
  }
  rows.sort((a, b) => String(a.f).localeCompare(String(b.f)) || String(a.s).localeCompare(String(b.s)));
  return { total: rows.length, counts, rows };
}
function mdCell(s) { return String(s || "").replace(/\|/g, "\\|").replace(/\s+/g, " ").trim(); }
export function gapsReport(data) {
  const g = licenceGaps(data);
  const lines = [
    "# Image Library licence gaps",
    "",
    "Generated by `node tools/build-image-library.mjs` (see `licenceGaps` in that file). Every built Image Library item whose licence (`li`) could not be determined from its structured fields or its caption tail, listed by source so nothing is silently shipped with an empty licence. Items with a credit but no licence show the credit in the last column.",
    "",
    "Total items with no licence determined: " + g.total + " of " + (data ? data.total : 0) + ".",
    "",
    "| Source | Items with no licence |",
    "| --- | --- |",
  ];
  for (const f of Object.keys(g.counts).sort()) lines.push("| " + mdCell(f) + " | " + g.counts[f] + " |");
  lines.push("", "## Items", "", "| Source | Image | Title | From | Credit known |", "| --- | --- | --- | --- | --- |");
  for (const r of g.rows) lines.push("| " + mdCell(r.f) + " | " + mdCell(r.s) + " | " + mdCell(r.t) + " | " + mdCell(r.rn || r.ri) + " | " + mdCell(r.cr) + " |");
  lines.push("");
  return lines.join("\n");
}
/* Resolve a bank path (v1/...) or root path the way kb-figure.js imgUrl does. */
export function bankUrl(src) {
  const p = String(src || "").replace(/^\/+/, "");
  return /^v\d{1,3}\//.test(p) ? "/api/prep/bank/" + p : "/" + p;
}
function normJoin(base, file) {
  const parts = (base + "/" + file).split("/");
  const out = [];
  for (const p of parts) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
  return "/" + out.join("/");
}
const STOP = new Set(["the", "and", "of", "in", "with", "for", "to", "a", "an", "on", "by", "from", "its", "case", "long", "short"]);
function words(t) { return new Set(String(t || "").toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 2 && !STOP.has(x))); }
function readJSON(p) { try { return JSON.parse(fs.readFileSync(p, "utf8")); } catch { return null; } }
function listJSON(dir) {
  try { return fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort(); } catch { return []; }
}
/* Extract a top-level JS array literal assigned to `name` from a content file. */
function jsArray(file, name) {
  const src = fs.readFileSync(file, "utf8");
  const m = src.match(new RegExp("var " + name + " = (\\[[\\s\\S]*?\\]);"));
  if (!m) return [];
  return JSON.parse(m[1]);
}

const SYS_DISPLAY = { eye: "Eye", cardiology: "Cardiology" };
function sysName(slug, raw) { return SYS_DISPLAY[slug] || clean(raw) || slug; }
/* Canonical first level: source system strings are free text (500+ variants), so
 * every source is folded into one specialty list the phone can show. */
export function canonicalSystem(raw) {
  const t = String(raw || "").toLowerCase();
  if (/\bpsych|\bmental\b|behavioral|behavioural|substance/.test(t)) return "Psychiatry";
  if (/neuro|nervous|brain|spinal|neuromuscular|epilep/.test(t)) return "Neurology";
  if (/ophthalm|eye|visual|retin|ocular/.test(t)) return "Eye";
  if (/cardio|vascular|heart|hypertens/.test(t)) return "Cardiology";
  if (/respir|pulmon|thorac|lung|airway|sleep/.test(t)) return "Respiratory";
  if (/\brenal\b|nephro|genitourinary|urolog|kidney|urinary/.test(t)) return "Renal and Urology";
  if (/gastro|hepat|biliary|intestinal|colorectal|pancrea|anorectal|peritoneum|abdominal/.test(t)) return "Gastroenterology";
  if (/endocrin|metabol|diabet|thyroid|adrenal|pituitary|genetic/.test(t)) return "Endocrine and Metabolic";
  if (/infect|microbiol|parasit|tropical|viral|bacterial|mycos|spirochet|helminth/.test(t)) return "Infectious Diseases";
  if (/haem|hemat|blood|transfusion|reticuloendothelial/.test(t)) return "Haematology";
  if (/oncol|cancer|malignan|sarcoma|tumour|tumor|leukaem|leukem|lymphoma/.test(t)) return "Oncology";
  if (/musculo|orthopaed|rheumat|bone|joint|spine|skeletal|connective tissue|hand and peripheral/.test(t)) return "Orthopaedics and Rheumatology";
  if (/skin|dermat|integument|tricholog|nail/.test(t)) return "Dermatology";
  if (/obstetric|gynaec|gynec|reproductive|women|fetal|placent/.test(t)) return "Obstetrics and Gynaecology";
  if (/paediatric|pediatric|child|neonat|infant/.test(t)) return "Paediatrics";
  if (/anaesthe|anesthe/.test(t)) return "Anaesthesia";
  if (/emergency|critical care|trauma|intensive/.test(t)) return "Emergency and Critical Care";
  if (/radiolog|imaging|radiodiagnosis/.test(t)) return "Radiology";
  if (/\bent\b|otorhino|ear|nose|throat|laryng|audiolog|salivary|maxillofacial|dental|oral/.test(t)) return "ENT and Head and Neck";
  if (/forensic|toxicolog|envenomation|occupational|environmental/.test(t)) return "Forensic and Toxicology";
  if (/community|population|epidemiolog|biostatistic|statistics|public health|health promotion|preventive/.test(t)) return "Community Medicine";
  if (/anatomy|embryolog/.test(t)) return "Anatomy";
  if (/physiolog/.test(t)) return "Physiology";
  if (/biochem|molecular|cellular|lipid|nutrition/.test(t)) return "Biochemistry";
  if (/pharmacolog/.test(t)) return "Pharmacology";
  if (/patholog|laboratory medicine|immunolog|allergy|immune/.test(t)) return "Pathology and Immunology";
  if (/clinical skills|professional behaviours/.test(t)) return "Clinical Skills";
  if (/surger|surgical|operative|transplant|plastic|breast|general surgery/.test(t)) return "Surgery";
  if (/medicine|medical|internal|chronic|acute care|geriatric|multisystem|systemic|rehabilitation|palliative|functional/.test(t)) return "Medicine";
  return "Medicine";
}

export function buildAll(root = ROOT) {
  const items = [];
  const seen = new Set();
  let dupes = 0;
  const push = (e) => {
    if (!e.s || !e.c) return;
    if (seen.has(e.s)) { dupes++; return; }
    seen.add(e.s);
    // Owner 2026-12-16: no AI model name in any credit.
    const cr = ATTRIB.clean(e.cr);
    if (e.cr && cr !== e.cr) e.cr = cr || (e.o === "stewardmd" ? "StewardMD" : "");
    items.push(e);
  };
  const taxSubjects = {};
  const tax = readJSON(path.join(root, "prep/taxonomy.json"));
  if (tax) for (const b of tax.branches || []) for (const s of b.subjects || []) {
    taxSubjects[s.id] = typeof s.name === "object" ? s.name.en : s.name;
  }
  const subjectName = (id) => taxSubjects[id] || String(id || "General").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  /* Where every image can be read (owner 2026-11-13): the PrepNucleus lesson that shows it (opened for Pro) and the
     Knowledge Library article that holds it (kb-placement.mjs: the shipped article, never a bare unbundled page).
     Lessons reuse KB figure files, so both are keyed by the image URL. */
  const P = placement(root);
  const lessonBySrc = new Map(), articleBySrc = new Map();
  for (const f of listJSON(path.join(root, "prep/lessons/v1"))) {
    if (f === "index.json") continue;
    const d = readJSON(path.join(root, "prep/lessons/v1", f));
    if (!d || !Array.isArray(d.steps) || !d.module || !d.subject) continue;
    d.steps.forEach((st, i) => {
      const v = st && st.vis;
      if (!v || v.kind !== "image" || !v.src) return;
      const u = bankUrl(v.src);
      if (!lessonBySrc.has(u)) lessonBySrc.set(u, []);
      lessonBySrc.get(u).push({ ls: f.replace(/\.json$/, ""), lm: d.module, lsj: d.subject, lst: i, words: words(d.title) });
    });
  }
  for (const dir of ["kb/diseases", "kb/reference"]) {
    for (const f of listJSON(path.join(root, dir))) {
      const d = readJSON(path.join(root, dir, f));
      if (!d || !d.id || !Array.isArray(d.figures)) continue;
      const t = P.target(d.id); if (!t) continue;
      for (const fig of d.figures) if (fig && fig.type === "image" && fig.src) { const u = bankUrl(fig.src); if (!articleBySrc.has(u) || t === d.id) articleBySrc.set(u, t); }
    }
  }
  // Several lessons can reuse one image: the one whose title shares most words with the image's title and caption.
  const links = (u, text) => {
    const o = {}, all = lessonBySrc.get(u) || [], ka = articleBySrc.get(u), w = words(text);
    let ls = null, best = -1;
    for (const l of all) { let n = 0; for (const x of l.words) if (w.has(x)) n++; if (n > best) { best = n; ls = l; } }
    if (ls) { o.ls = ls.ls; o.lm = ls.lm; o.lsj = ls.lsj; o.lst = ls.lst; }
    if (ka) { o.ka = ka; o.kn = clean(P.name(ka)); }
    return o;
  };
  const push0 = push;
  const pushL = (e) => push0(Object.assign(e, links(e.s, e.t + " " + e.c + " " + (e.rn || ""))));

  /* 1. Knowledge Library figures (kb/reference + kb/diseases figures[] type image) */
  for (const dir of ["kb/reference", "kb/diseases"]) {
    for (const f of listJSON(path.join(root, dir))) {
      const d = readJSON(path.join(root, dir, f));
      if (!d || !Array.isArray(d.figures)) continue;
      const system = canonicalSystem(clean(d.system) || "General");
      for (const fig of d.figures) {
        if (!fig || fig.type !== "image" || !/^v\d{1,3}\/kb\/media\/[a-z0-9-]{2,80}\.webp$/.test(String(fig.src || ""))) continue;
        const cap = captionOf(fig);
        if (!cap) continue;
        const at = attributionOf(fig);
        pushL({ s: bankUrl(fig.src), t: clean(fig.title) || clean(d.name), c: cap, a: clean(fig.alt),
          ar: Number(fig.ar) || null, k: kindOf(fig.title + " " + cap, "Illustration"),
          o: originOf(fig.caption + " " + (fig.licence || "")), f: "Library", ri: d.id, rn: clean(d.name),
          cr: at.cr, li: at.li, ...(at.u ? { u: at.u } : {}), lk: "kb", sys: slugify(system), sysName: sysName(slugify(system), system) });
      }
    }
  }

  /* 2. PrepNucleus lesson images (prep/lessons/v1 steps vis kind image) */
  for (const f of listJSON(path.join(root, "prep/lessons/v1"))) {
    if (f === "index.json") continue;
    const d = readJSON(path.join(root, "prep/lessons/v1", f));
    if (!d || !Array.isArray(d.steps)) continue;
    const system = canonicalSystem(subjectName(d.subject));
    d.steps.forEach((st, i) => {
      const v = st && st.vis;
      if (!v || v.kind !== "image" || !v.src) return;
      const cap = captionOf(v);
      if (!cap) return;
      const at = attributionOf(v);
      pushL({ s: bankUrl(v.src), t: clean(d.title), c: cap, a: clean(v.alt), ar: Number(v.ar) || null,
        k: kindOf(cap, /-ph\d+\.webp$/.test(v.src) ? "Photo" : "Illustration"), o: originOf(cap + " " + at.li), f: "Lessons", ri: d.module || f.replace(/\.json$/, ""),
        rn: clean(d.title), cr: at.cr, li: at.li, ...(at.u ? { u: at.u } : {}), lk: "lesson", sys: slugify(system), sysName: system, step: i });
    });
  }

  /* 3. ECG library (KardiqX base 100 + textbook pack, the prep-imglearn ECG atlas) */
  for (const [file, name] of [["kardiox-content.js", "ECGS"], ["kardiox-content-pack.js", "PACK"]]) {
    let list = [];
    try { list = jsArray(path.join(root, file), name); } catch { list = []; }
    for (const e of list) {
      if (!e || !e.ecgImage) continue;
      const cap = clean(e.pearl) || clean((e.diagnosticCriteria || [])[0]) || clean(e.overview) || clean(e.title);
      if (!cap) continue;
      push({ s: e.ecgImage, t: clean(e.title), c: cap, a: clean(e.title), ar: null, k: "ECG", o: "other",
        f: "ECG library", ri: e.id, rn: clean(e.title), cr: clean((e.references || [])[0] || e.source || ""),
        li: "", lk: "ecg", sys: "cardiology", sysName: "Cardiology" });
    }
  }

  /* 4. Eye atlas + PSM chart atlas (prep-imglearn manifests, R2 maikimg bank) */
  for (const [file, from, lk] of [["prep/imglearn/eye.json", "Eye atlas", "eye"], ["prep/imglearn/psm.json", "Chart atlas", "prep"]]) {
    const m = readJSON(path.join(root, file));
    for (const c of (m && m.items) || []) {
      if (!c || !c.img) continue;
      const cap = captionOf({ caption: c.reason, finding: c.finding, title: c.dx });
      if (!cap) continue;
      push({ s: "/api/prep/bank/img/maikimg/" + c.img, t: clean(c.dx), c: cap, a: clean(c.dx), ar: null,
        k: kindOf(c.modality + " " + c.dx, "Clinical photo"), o: originOf((c.credit || "") + " " + (c.licence || "")),
        f: from, ri: c.img, rn: clean(c.dx), cr: clean(c.credit), li: clean(c.licence), lk,
        sys: from === "Eye atlas" ? "eye" : "community-medicine",
        sysName: from === "Eye atlas" ? "Eye" : "Community Medicine" });
    }
  }

  /* 5. Specialty learn media (credits.json): Ophthalmós, Tokós, Narkē */
  const LEARN = [
    ["ophthalmos/learn/media/credits.json", "/ophthalmos/learn/media", "Ophthalmós", "eye", "Eye", "ophthalmos"],
    ["tokos/learn/media/credits.json", "/tokos/learn/media", "Tokós", "obstetrics-and-gynaecology", "Obstetrics and Gynaecology", "tokos"],
    ["narke/learn/media/credits.json", "/narke/learn/media", "Narkē", "anaesthesia", "Anaesthesia", "narke"],
  ];
  for (const [file, base, from, sys, name, lk] of LEARN) {
    const d = readJSON(path.join(root, file));
    for (const m of (d && d.items) || []) {
      if (!m || !m.file) continue;
      const cap = captionOf(m);
      if (!cap) continue;
      const en = (x) => clean(typeof x === "object" ? (x && x.en) : x);
      push({ s: normJoin(base, m.file), t: en(m.caption).slice(0, 80) || m.id, c: cap, a: en(m.alt),
        ar: m.w && m.h ? +(m.w / m.h).toFixed(4) : null,
        k: kindOf(en(m.alt) + " " + cap, m.kind === "photo" ? "Clinical photo" : "Illustration"),
        o: originOf((m.source || "") + " " + (m.author || "") + " " + (m.licence || "")),
        f: from, ri: m.id, rn: en(m.caption).slice(0, 80) || m.id, cr: clean(m.author), li: clean(m.licence),
        lk, sys, sysName: name });
    }
  }

  /* 6. CliniX skill images (only licence-cleared, file-backed media) */
  const cx = readJSON(path.join(root, "clinix/media/manifest.json"));
  for (const id of Object.keys((cx && cx.media) || {})) {
    const m = cx.media[id];
    if (!m || m.kind !== "image" || !m.src || m.cleared !== true) continue;
    const cap = captionOf(m);
    if (!cap) continue;
    push({ s: m.src, t: cap.slice(0, 80), c: cap, a: cap, ar: null, k: kindOf(cap, "Clinical photo"),
      o: originOf((m.sourceUrl || "") + " " + (m.attribution || "") + " " + (m.licence || "")),
      f: "CliniX", ri: id, rn: cap.slice(0, 80), cr: clean(m.attribution), li: clean(m.licence),
      lk: "clinix", sys: "clinical-skills", sysName: "Clinical Skills" });
  }

  /* 7. PrepNucleus pearl figures (our own SVGs with credits) */
  const pearl = readJSON(path.join(root, "prep/pearl-figs/credits.json"));
  for (const c of Array.isArray(pearl) ? pearl : []) {
    if (!c || !c.id) continue;
    const system = canonicalSystem(subjectName(c.subject));
    push({ s: "/prep/pearl-figs/" + c.id, t: clean(c.title), c: clean(c.title), a: clean(c.title), ar: null,
      k: "Illustration", o: "stewardmd", f: "Pearls", ri: c.id, rn: clean(c.title),
      cr: clean(c.author), li: clean(c.licence), lk: "prep", sys: slugify(system), sysName: system });
  }

  /* 7a. Teaching animations (kb/imglib/gifs.json, owner 2026-11-23): one GIF per mechanism, shared by every module. */
  const gifs = readJSON(path.join(root, "kb/imglib/gifs.json"));
  for (const g of (gifs && gifs.items) || []) {
    if (!g || !/^[\w./-]+\.(?:gif|webp)$/.test(String(g.file || ""))) continue;
    const system = canonicalSystem(g.system);
    pushL({ s: "/" + g.file, t: clean(g.title), c: clean(g.caption), a: clean(g.title), ar: 1.778, k: "Animation",
      o: "stewardmd", f: "Animations", rn: clean(g.title), cr: clean(gifs.credit), li: clean(gifs.licence),
      sys: slugify(system), sysName: sysName(slugify(system), system) });
  }

  /* 7b. Qbank question images (owner 2026-11-20: every Qbank image also goes to the Image Bank). Snapshot from
   *    tools/snapshot-qbank-images.mjs: built-in bank images plus images attached through the fix route. The caption is
   *    the question's own key point; Commons images keep author, licence and their file page for attribution.
   *    Placed before the Commons pathology top-up so the per-system byte budget is spent on Qbank images first. */
  const qb = readJSON(path.join(root, "kb/imglib/qbank-images.json"));
  for (const m of (qb && qb.items) || []) {
    const cap = clean(m && m.caption);
    /* Keys are paths under prep-bank/: versioned bank images (v16/...) or overlay images (img/<set>/...). */
    if (!m || !/^(v\d{1,3}|img)\/[\w./-]+$/.test(String(m.key || "")) || cap.length < 20) continue;
    const system = canonicalSystem(subjectName(m.subject));
    const commons = !!(m.page && /^https:\/\/commons\.wikimedia\.org\//.test(m.page) && m.licence);
    const title = clean(m.title) || subjectName(m.subject);
    push({ s: "/api/prep/bank/" + m.key, t: title, c: cap, a: title, ar: null, k: kindOf(cap + " " + title, "Clinical photo"),
      o: commons ? "commons" : "stewardmd", f: "Qbank", ri: m.module, rn: subjectName(m.subject),
      cr: commons ? clean(m.author) : "", li: commons ? clean(m.licence) : "", lk: commons ? "commons" : "prep",
      ...(commons ? { u: m.page } : {}), sys: slugify(system), sysName: sysName(slugify(system), system) });
  }

  /* 8. Openly licensed pathology and histology micrographs from Wikimedia Commons (tools/fetch-commons-pathology.mjs:
   *    CC BY, CC BY-SA, CC0 or public domain only; the uploader's own English description is the caption). The
   *    viewer shows author and licence and links to the Commons file page, which is the attribution CC BY asks for. */
  const COMMONS_BUDGET = 680 * 1024, sysBytes = new Map();
  for (const it of items) sysBytes.set(it.sys, (sysBytes.get(it.sys) || 0) + JSON.stringify(it).length);
  const cp = readJSON(path.join(root, "kb/imglib/commons-pathology.json"));
  for (const m of (cp && cp.items) || []) {
    const src = commonsSrc(m && m.src);
    if (!src || !m.licence || !/^https:\/\/commons\.wikimedia\.org\//.test(String(m.page || ""))) continue;
    const cap = tidyCommonsCaption(m.caption);
    if (cap.length < 20) continue;
    const system = clean(m.system) || "Pathology and Immunology";
    /* Title stands in for alt and ref name (the viewer falls back to it), and each system file keeps a byte budget
     * so the per-system download stays phone-sized: the in-app sources fill first, Commons tops up. */
    const e = { s: src, t: commonsTitle(m.title, cap), c: cap, ar: m.w && m.h ? +(m.w / m.h).toFixed(3) : null,
      k: clean(m.kind) || "Histopathology", o: "commons", f: m.kind === "Histology" ? "Commons histology" : "Commons pathology",
      cr: tidyCommonsCaption(m.author).slice(0, 100), li: clean(m.licence), lk: "commons", u: m.page,
      sys: slugify(system), sysName: sysName(slugify(system), system) };
    const len = JSON.stringify(e).length;
    if ((sysBytes.get(e.sys) || 0) + len > COMMONS_BUDGET) continue;
    sysBytes.set(e.sys, (sysBytes.get(e.sys) || 0) + len);
    push(e);
  }

  /* 9. Redrawn textbook figures (kb/imglib/redraw-figures.json): phone-sized WebPs on R2 (/api/prep/bank/figs-redraw/).
   *    Appended after Commons so every existing item keeps its exact index in <slug>.json (placement shards).
   *    Internal provenance (book/page) is NEVER emitted into kb/dist/imglib/. */
  const REDRAW_KINDS = {
    diagram: "Diagram", chart: "Chart", table: "Table", flowchart: "Flowchart",
    anatomy: "Anatomy", procedure: "Procedure",
    clinical_photo: "Clinical photo", photo: "Clinical photo", microscopy: "Clinical photo", ecg_tracing: "Clinical photo",
    other: "Illustration",
  };
  const rf = readJSON(path.join(root, "kb/imglib/redraw-figures.json"));
  for (const m of (rf && rf.items) || []) {
    const src = clean(m && m.src);
    const cap = clean(m && m.caption);
    if (!/^\/api\/prep\/bank\/figs-redraw\/[a-z0-9-]{2,40}\/[a-z0-9_-]{2,80}\.(?:webp|jpg)$/.test(src) || !cap) continue;
    const system = canonicalSystem(m.system);
    const slug = slugify(system);
    const k = REDRAW_KINDS[String(m.kind || "").toLowerCase()] || "Illustration";
    const tags = Array.isArray(m.tags) ? m.tags.map(clean).filter(Boolean) : [];
    push({ s: src, t: clean(m.title) || m.id, c: cap, a: clean(m.alt),
      ar: Number(m.ar) || null, k, o: "stewardmd", f: "Redrawn figures",
      ri: clean(m.id), rn: clean(m.title), ...(tags.length ? { tg: tags } : {}),
      cr: "StewardMD original", li: "StewardMD original", lk: "redraw", rf: 1,
      sys: slug, sysName: sysName(slug, system) });
  }

  /* 10. Owner plates (kb/imglib/owner-plates.json, owner 2026-12-21): StewardMD
   * original plates added straight to the library, inlined as data URIs
   * (connector cannot push binary; same pixels, ships offline). Appended after the redrawn figures and written to
   * <slug>-extra.json (ex: 1) so every existing item keeps its exact index in
   * topics.json and the placement shards. The app always loads the extra file,
   * redraw toggle or not, so an owner plate never hides with that toggle. */
  const plates = readJSON(path.join(root, "kb/imglib/owner-plates.json"));
  for (const m of (plates && plates.items) || []) {
    const cap = clean(m && m.caption);
    if (!m || !/^[\w./-]+\.(?:webp|jpg|png)$/.test(String(m.file || "")) || !cap) continue;
    const system = canonicalSystem(m.system);
    const slug = slugify(system);
    const tags = Array.isArray(m.tags) ? m.tags.map(clean).filter(Boolean) : [];
    const les = m.lesson && typeof m.lesson === "object" ? m.lesson : {};
    push({ s: /^data:image\/(?:webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(String(m.data || "")) ? m.data : "/" + m.file, t: clean(m.title) || m.id, c: cap, a: clean(m.alt),
      ar: m.w && m.h ? +(m.w / m.h).toFixed(4) : null, k: clean(m.kind) || "Illustration",
      o: "stewardmd", f: clean(m.from) || "Library", ri: clean(m.id), rn: clean(m.title),
      ...(tags.length ? { tg: tags } : {}),
      cr: clean(plates.credit) || "StewardMD", li: clean(plates.licence) || "StewardMD original",
      lk: "ophthalmos", ex: 1,
      ...(les.ls ? { ls: clean(les.ls), lm: clean(les.lm), lsj: clean(les.lsj), lst: Number(les.lst) || 0 } : {}),
      sys: slug, sysName: sysName(slug, system) });
  }

  /* Group by system, stable order: count desc, then name. */
  const bySys = new Map();
  for (const e of items) {
    if (!bySys.has(e.sys)) bySys.set(e.sys, { slug: e.sys, name: e.sysName, items: [] });
    bySys.get(e.sys).items.push(e);
  }
  const systems = [...bySys.values()].map((g) => {
    const base0 = g.items.find((e) => !e.rf) || g.items[0];
    return {
      slug: g.slug, name: g.name, count: g.items.length,
      baseCount: g.items.filter((e) => !e.rf && !e.ex).length,
      redrawCount: g.items.filter((e) => !!e.rf).length,
      extraCount: g.items.filter((e) => !!e.ex).length,
      sample: base0 ? base0.s : "",
    };
  }).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const bySystem = {};
  for (const g of bySys.values()) bySystem[g.slug] = g.items.map(({ sys, sysName, ...rest }) => rest);
  return { total: items.length, dupes, systems, bySystem };
}

export function writeIndex(outDir, data) {
  fs.mkdirSync(outDir, { recursive: true });
  for (const f of fs.readdirSync(outDir)) if (f.endsWith(".json")) fs.unlinkSync(path.join(outDir, f));
  const sizes = {};
  const sysMeta = [];
  let baseTotal = 0, extraTotal = 0;
  for (const s of data.systems) {
    const all = data.bySystem[s.slug] || [];
    const base = all.filter((e) => !e.rf && !e.ex);
    const redraw = all.filter((e) => !!e.rf);
    const extra = all.filter((e) => !!e.ex);
    baseTotal += base.length;
    extraTotal += extra.length;
    const body = JSON.stringify({ v: 1, system: s.slug, name: s.name, items: base });
    fs.writeFileSync(path.join(outDir, s.slug + ".json"), body);
    sizes[s.slug] = Buffer.byteLength(body);
    if (extra.length) {
      const ebody = JSON.stringify({ v: 1, system: s.slug, name: s.name, items: extra });
      fs.writeFileSync(path.join(outDir, s.slug + "-extra.json"), ebody);
      sizes[s.slug + "-extra"] = Buffer.byteLength(ebody);
    }
    if (redraw.length) {
      const MAX_PART = 650 * 1024;
      const parts = [];
      let cur = [];
      const hdrLen = Buffer.byteLength(JSON.stringify({ v: 1, system: s.slug, name: s.name, items: [] }));
      let curLen = hdrLen;
      for (const item of redraw) {
        const itemLen = Buffer.byteLength(JSON.stringify(item)) + (cur.length ? 1 : 0);
        if (cur.length && curLen + itemLen > MAX_PART) {
          parts.push(cur);
          cur = [item];
          curLen = hdrLen + Buffer.byteLength(JSON.stringify(item));
        } else {
          cur.push(item);
          curLen += itemLen;
        }
      }
      if (cur.length) parts.push(cur);
      parts.forEach((part, pi) => {
        const suffix = pi === 0 ? "-redraw" : `-redraw-${pi + 1}`;
        const rbody = JSON.stringify({ v: 1, system: s.slug, name: s.name, items: part });
        fs.writeFileSync(path.join(outDir, s.slug + suffix + ".json"), rbody);
        sizes[s.slug + suffix] = Buffer.byteLength(rbody);
      });
      sysMeta.push({
        slug: s.slug, name: s.name, count: s.count, baseCount: base.length,
        redrawCount: redraw.length,
        ...(extra.length ? { extraCount: extra.length } : {}),
        ...(parts.length > 1 ? { redrawParts: parts.length } : {}),
        sample: s.sample,
      });
    } else {
      sysMeta.push({
        slug: s.slug, name: s.name, count: s.count, baseCount: base.length,
        ...(extra.length ? { extraCount: extra.length } : {}),
        sample: s.sample,
      });
    }
  }
  const index = { v: 1, total: data.total, baseTotal, extraTotal, systems: sysMeta };
  fs.writeFileSync(path.join(outDir, "index.json"), JSON.stringify(index));
  return sizes;
}

/* ---------- Topics: one shared picture bank reused by every module (owner 2026-11-23) ----------
 * Each picture is tagged, automatically, with the topics its title and caption name: KB disease and reference article
 * names and aliases, drug generics, drug classes (prep/figures/figures.json terms, so a class picture also reaches every
 * drug in that class: Tamsulosin gets the alpha-blocker pictures), SurgX operations and the animation titles.
 * Writes topics.json { v, sys: [slug...], t: { "<topic key>": [[sysIndex, itemIndex], ...] } }; a screen looks up the
 * longest topic phrases in its own title (SMD_IMGLIB.topicKeys) and shows those pictures in a strip. */
const TOPIC_GENERIC = new Set(["pain", "fever", "cell", "cells", "blood", "heart", "lung", "lungs", "liver", "kidney", "skin",
  "bone", "brain", "eye", "ear", "nose", "infection", "disease", "syndrome", "injury", "tumour", "tumor", "cancer", "shock",
  "anatomy", "physiology", "pharmacology", "pathology", "surgery", "medicine", "drug", "drugs", "normal", "acute", "chronic",
  "trauma", "mass", "cyst", "ulcer", "fracture", "headache", "cough", "rash", "oedema", "edema", "anaemia", "anemia", "insulin",
  "oxygen", "water", "sodium", "potassium", "calcium", "iron", "vitamin", "hormone", "receptor", "enzyme", "protein",
  // qualifiers that name no topic on their own ("Community acquired pneumonia (non-severe)" must not pull "severe")
  "severe", "mild", "moderate", "non", "nonsevere", "early", "late", "primary", "secondary", "type", "stage", "grade",
  "left", "right", "upper", "lower", "adult", "child", "children", "paediatric", "pediatric", "male", "female", "simple",
  "complex", "complete", "partial", "total", "open", "closed", "minor", "major", "common", "rare", "overview", "introduction",
  "management", "treatment", "diagnosi", "clinical", "feature", "sign", "symptom", "approach", "basic", "advanced", "review",
  "summary", "case", "example", "image", "picture", "diagram", "figure", "illustration", "photo", "view", "section", "part"]);
export function topicWords(s) {
  return String(s || "").toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9]+/).filter(Boolean)
    .map((w) => (w.length > 4 && /[^s]s$/.test(w) ? w.slice(0, -1) : w));
}
export function topicKey(s) { return topicWords(s).join(" "); }
function phrasesOf(name) {
  return String(name || "").replace(/\([^)]*\)/g, " ").split(/\s*(?:\/|,|;|:| - | and | or )\s*/i)
    .map(topicKey).filter((k) => k.length >= 4 && !TOPIC_GENERIC.has(k) && !STOP.has(k) && !/^\d+$/.test(k));
}
export function ngrams(words, max = 6) {
  const out = new Set();
  for (let i = 0; i < words.length; i++) for (let n = 1; n <= max && i + n <= words.length; n++) out.add(words.slice(i, i + n).join(" "));
  return out;
}
export function buildTopics(data, root = ROOT, cap = 16) {
  const vocab = new Set();
  const addName = (n) => { for (const k of phrasesOf(n)) vocab.add(k); };
  for (const dir of ["kb/diseases", "kb/reference"]) for (const f of listJSON(path.join(root, dir))) {
    const d = readJSON(path.join(root, dir, f)); if (!d) continue;
    addName(d.name); for (const a of Array.isArray(d.aliases) ? d.aliases : []) addName(a);
  }
  for (const f of listJSON(path.join(root, "surgx/procedures"))) {
    const d = readJSON(path.join(root, "surgx/procedures", f)); if (!d) continue;
    addName(d.title); for (const a of Array.isArray(d.aliases) ? d.aliases : []) addName(a);
  }
  const figs = (readJSON(path.join(root, "prep/figures/figures.json")) || {}).figures || [];
  for (const fg of figs) for (const g of Object.keys(fg.drugs || {})) addName(g);
  for (const m of fs.readFileSync(path.join(root, "drugs.js"), "utf8").matchAll(/\bgeneric:"([^"]{3,60})"/g)) addName(m[1]);
  const gifs = readJSON(path.join(root, "kb/imglib/gifs.json"));
  for (const g of (gifs && gifs.items) || []) addName(g.title);
  for (const fg of figs) for (const k of phrasesOf(fg.title)) if (k.includes(" ")) vocab.add(k);
  // Short picture titles are topics too ("Pneumonia", "Appendicitis"), so a lesson or article of that name finds them.
  for (const slug of Object.keys(data.bySystem)) for (const e of data.bySystem[slug]) if (topicWords(e.t).length <= 4) addName(e.t);

  const sys = data.systems.map((s) => s.slug), bc = data.systems.map((s) => (s.baseCount != null ? s.baseCount : s.count)),
    rc = data.systems.map((s) => s.redrawCount || 0), direct = new Map(), byClass = new Map();
  // Order inside a topic: named in the picture's title before only in its caption, then animation, own, Commons.
  const rank = (e, inTitle) => (inTitle ? 0 : 3) + (e.k === "Animation" ? 0 : e.o === "stewardmd" ? 1 : 2);
  const classRe = figs.map((fg) => { try { return new RegExp("\\b(?:" + (fg.terms || []).join("|") + ")", "i"); } catch { return null; } });
  sys.forEach((slug, si) => (data.bySystem[slug] || []).forEach((e, ii) => {
    const text = [e.t, e.c, e.rn, ...(e.tg || [])].join(" "), tg = ngrams(topicWords(e.t));
    for (const g of ngrams(topicWords(text))) if (vocab.has(g)) { if (!direct.has(g)) direct.set(g, []); direct.get(g).push([si, ii, rank(e, tg.has(g))]); }
    figs.forEach((fg, fi) => { if (classRe[fi] && (fg.terms || []).length && classRe[fi].test(text)) { if (!byClass.has(fi)) byClass.set(fi, []); byClass.get(fi).push([si, ii, rank(e, classRe[fi].test(e.t))]); } });
  }));
  const t = {};
  const put = (k, refs) => {
    const seen = new Set((t[k] || []).map((r) => r[0] + ":" + r[1])), out = t[k] || [];
    for (const r of refs.slice().sort((a, b) => a[2] - b[2])) { if (out.length >= cap) break; const id = r[0] + ":" + r[1]; if (!seen.has(id)) { seen.add(id); out.push([r[0], r[1]]); } }
    if (out.length) t[k] = out;
  };
  for (const [k, refs] of direct) put(k, refs);
  figs.forEach((fg, fi) => {
    const refs = byClass.get(fi); if (!refs) return;
    for (const g of Object.keys(fg.drugs || {})) put(topicKey(g), refs);
    for (const k of phrasesOf(fg.title)) if (k.includes(" ")) put(k, refs);
  });
  return { v: 1, sys, bc, rc, t };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const oi = process.argv.indexOf("--out");
  const outDir = oi >= 0 ? path.resolve(process.argv[oi + 1]) : path.join(ROOT, "kb/dist/imglib");
  const data = buildAll(ROOT);
  const sizes = writeIndex(outDir, data);
  const topics = buildTopics(data, ROOT);
  fs.writeFileSync(path.join(outDir, "topics.json"), JSON.stringify(topics));
  if (!process.argv.includes("--no-gaps")) {
    fs.writeFileSync(path.join(ROOT, "docs/image-library-licence-gaps.md"), gapsReport(data));
  }
  if (!process.argv.includes("--quiet")) {
    console.log(`image-library: ${data.total} images, ${data.dupes} duplicates skipped, ${data.systems.length} systems`);
    console.log(`  licence gaps: ${licenceGaps(data).total} items with no licence determined (docs/image-library-licence-gaps.md)`);
    for (const s of data.systems) console.log(`  ${s.slug}: ${s.count} (${Math.round(sizes[s.slug] / 1024)} KB)`);
    console.log(`  topics.json: ${Object.keys(topics.t).length} topics, ${Math.round(fs.statSync(path.join(outDir, "topics.json")).size / 1024)} KB`);
    console.log(`  index.json: ${Math.round(fs.statSync(path.join(outDir, "index.json")).size / 1024)} KB -> ${outDir}`);
  }
}
