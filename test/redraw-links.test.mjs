/* test/redraw-links.test.mjs — CliniX & PrepNucleus redrawn figure links (tools/build-redraw-links.mjs,
 * kb/imglib/redraw-figures-links.json, prep-lessons.js assignRedrawSteps, flag-off & ES5 checks). */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import vm from "node:vm";
import { bankPath } from "../functions/api/prep/bank/[[path]].js";
import { classifyBankPath, isGatedBankPath, mintBankSession, verifyImageQuery, resetBankGateMemory } from "../functions/_prep_bank_gate.js";
import {
  norm,
  stemWord,
  words,
  compatSystemsFor,
  compatForKbSystem,
  inferSubjectFromKey,
  figureVersion,
  figureBaseId,
  figureLinkPriority,
  buildMatcher,
  buildRedrawLinks,
  isDiagnosticFigure,
  figureNameSets,
  figureNamesPlace,
  splitSubPhrases,
  FALLBACK_COS_FLOOR,
} from "../tools/build-redraw-links.mjs";

const require = createRequire(import.meta.url);
const PREP_LESSONS_PURE = require("../prep-lessons.js");

test("build-redraw-links: norm, stemWord and words preserve -is/-us/-os and normalise UK/US spelling", () => {
  assert.equal(norm("Paediatric Anaemia & Oedema"), "pediatric anemia edema");
  assert.equal(norm("Gynaecology: Caesarean Tumour"), "gynecology cesarean tumor");
  assert.equal(stemWord("sepsis"), "sepsis");
  assert.equal(stemWord("plexus"), "plexus");
  assert.equal(stemWord("fractures"), "fracture");
  assert.equal(stemWord("arteries"), "artery");
  assert.deepEqual(words("Coronary arteries & sepsis"), ["coronary", "artery", "sepsis"]);
});

test("build-redraw-links: compatSystemsFor and inferSubjectFromKey map subjects accurately", () => {
  const resp = compatSystemsFor("pulmonology");
  assert.ok(resp && resp.has("Respiratory") && !resp.has("Obstetrics and Gynaecology"));
  const obg = compatSystemsFor("plab-obstetrics-gynaecology");
  assert.ok(obg && obg.has("Obstetrics and Gynaecology"));
  assert.equal(compatSystemsFor("medicine"), null);
  assert.equal(compatSystemsFor("adult-health-medicine"), null);

  assert.equal(inferSubjectFromKey("med-acs"), "medicine");
  assert.equal(inferSubjectFromKey("sur-breast-cancer"), "surgery");
  assert.equal(inferSubjectFromKey("oph-glaucoma"), "ophthalmology");
  assert.equal(inferSubjectFromKey("ana-axilla-plexus"), "anatomy");
  assert.equal(inferSubjectFromKey("unknown-topic"), "");

  assert.ok(compatForKbSystem("Paediatrics").has("Paediatrics"));
  assert.ok(compatForKbSystem("Obstetrics").has("Obstetrics and Gynaecology"));
  assert.ok(compatForKbSystem("Ophthalmology").has("Eye"));
  assert.ok(compatForKbSystem("Orthopaedics").has("Orthopaedics and Rheumatology"));
  assert.ok(compatForKbSystem("Dermatology").has("Dermatology"));
  assert.equal(compatForKbSystem("Internal Medicine"), null);

  const neoHint = compatSystemsFor(new Set(["Paediatrics"]));
  assert.ok(neoHint && neoHint.has("Paediatrics") && neoHint.size === 1);
});

test("build-redraw-links: buildMatcher enforces tag specificity, system compatibility, population guards and max-2 cap", () => {
  const sample = [
    {
      id: "rdf-acs-1",
      title: "Acute Coronary Syndrome Evaluation and Management Algorithm",
      system: "Cardiology",
      tags: ["acute coronary syndrome", "stemi", "nstemi", "ecg", "troponin", "antiplatelet"],
    },
    {
      id: "rdf-acs-2",
      title: "Acute Coronary Syndrome Evaluation and Management Algorithm",
      system: "Cardiology",
      tags: ["acute coronary syndrome", "stemi", "unstable angina", "chest pain", "pci", "aspirin"],
    },
    {
      id: "rdf-acs-3",
      title: "ECG Localization in Acute Coronary Syndrome",
      system: "Cardiology",
      tags: ["acute coronary syndrome", "anterior wall mi", "inferior wall mi", "st elevation", "coronary artery", "leads"],
    },
    {
      id: "rdf-preg-asthma",
      title: "Management of Asthma in Pregnancy",
      system: "Obstetrics and Gynaecology",
      tags: ["asthma", "pregnancy", "bronchodilator", "inhaled corticosteroid", "obstetrics", "dyspnea"],
    },
    {
      id: "rdf-testis-1",
      title: "Testicular Torsion Anatomy and Doppler Findings",
      system: "Surgery",
      tags: ["testicular torsion", "scrotal pain", "male", "spermatic cord", "doppler", "urology"],
    },
    {
      id: "rdf-generic-only",
      title: "Approach to Fever",
      system: "Medicine",
      tags: ["fever", "infection", "pain", "edema", "shock", "anemia"],
    },
  ];
  const { matchTarget } = buildMatcher(sample);

  // Max-2 cap + deduplicates identical titles (rdf-acs-1 and rdf-acs-2 share title, so rdf-acs-3 takes 2nd slot)
  const acsHits = matchTarget(["Acute Coronary Syndrome"], "cardiology", 2);
  assert.equal(acsHits.length, 2);
  assert.equal(acsHits[0], "rdf-acs-1");
  assert.equal(acsHits[1], "rdf-acs-3");

  // Pregnancy figure must not attach to a non-pregnancy adult asthma target
  assert.deepEqual(matchTarget(["Bronchial Asthma"], "respiratory", 2), []);
  // Generic single-word tags alone ("fever") must not attach
  assert.deepEqual(matchTarget(["Fever"], "medicine", 2), []);
  // Male anatomy figure must not attach to female/pelvic gynaecology topic
  assert.deepEqual(matchTarget(["Female pelvic pain"], "obgyn", 2), []);
});

test("redraw-figures-links.json: schema, counts, no provenance leak, no em/en dashes, valid targets", () => {
  const links = JSON.parse(readFileSync(new URL("../kb/imglib/redraw-figures-links.json", import.meta.url), "utf8"));
  assert.equal(links.v, 1);
  assert.equal(links.origin, "StewardMD original");

  const figIds = Object.keys(links.figures);
  const buckets = [
    "clinix", "clinixSkills", "clinixStations",
    "lessons", "modules", "atlases",
    "kb", "protocols",
    "narke", "tokos", "ophthalmos", "neo",
  ];

  assert.equal(links.counts.figures, figIds.length);
  for (const b of buckets) {
    assert.ok(links[b] && typeof links[b] === "object", `missing bucket ${b}`);
    assert.equal(links.counts[b], Object.keys(links[b]).length, `counts.${b} mismatch`);
    assert.ok(Object.keys(links[b]).length > 0, `expected non-empty bucket ${b}`);
  }
  assert.ok(figIds.length >= 500, `expected >= 500 linked figures, got ${figIds.length}`);
  assert.ok(Object.keys(links.clinix).length >= 30);
  assert.ok(Object.keys(links.clinixSkills).length >= 50);
  assert.ok(Object.keys(links.clinixStations).length >= 15);
  assert.ok(Object.keys(links.lessons).length >= 800);
  assert.ok(Object.keys(links.modules).length >= 400);
  assert.ok(Object.keys(links.kb).length >= 500);
  assert.ok(Object.keys(links.protocols).length >= 40);
  assert.ok(Object.keys(links.atlases).length >= 10);

  const figPlaceCounts = {};
  const referenced = new Set();
  for (const b of buckets) {
    for (const [k, ids] of Object.entries(links[b])) {
      assert.ok(Array.isArray(ids) && ids.length >= 1 && ids.length <= 6, `${b}.${k}: expected 1..6 ids`);
      for (const id of ids) {
        assert.ok(links.figures[id], `missing figure ${id} referenced by ${b}.${k}`);
        referenced.add(id);
        figPlaceCounts[id] = (figPlaceCounts[id] || 0) + 1;
      }
    }
  }
  for (const [id, n] of Object.entries(figPlaceCounts)) {
    assert.ok(n >= 1 && n <= 12, `${id}: expected 1..12 places, got ${n}`);
  }
  assert.equal(referenced.size, figIds.length, "no orphan figures in dictionary");

  for (const [id, fig] of Object.entries(links.figures)) {
    assert.equal(fig.id, id);
    assert.equal(fig.o, "StewardMD original");
    assert.equal(/gemini/i.test(JSON.stringify(fig)), false, `${id} must not mention gemini`);
    assert.match(fig.s, /^\/api\/prep\/bank\/figs-redraw\/[a-z0-9-]+\/[a-z0-9_-]+\.(?:webp|jpg)$/);
    assert.ok(fig.t && fig.c && Array.isArray(fig.tg) && fig.tg.length >= 6);
    assert.equal("provenance" in fig, false, `${id} must not expose provenance`);
    assert.equal("book" in fig, false, `${id} must not expose book`);
    assert.equal("page" in fig, false, `${id} must not expose page`);
    const text = [fig.t, fig.c, fig.a, ...(fig.tg || [])].join(" ");
    assert.equal(/[\u2013\u2014]/.test(text), false, `${id} has em/en dash`);
  }

  // Spot-check real linked targets used in the app
  assert.ok(links.lessons["med-acs"] && links.lessons["med-acs"].length >= 1);
  assert.ok(links.clinix["copd"] && links.clinix["copd"].length >= 1);
  assert.ok(links.clinixSkills["skill.approach.hygiene"] && links.clinixSkills["skill.approach.hygiene"].length >= 1);
  assert.ok(links.clinixStations["osce.caesarean.surgical_steps_complications"] && links.clinixStations["osce.caesarean.surgical_steps_complications"].length >= 1);
  assert.ok(links.modules["med-acs"] && links.modules["med-acs"].length >= 1);
  assert.ok(links.atlases["ecg"] && links.atlases["ecg"].length >= 1);
  assert.ok(links.kb["cystic_fibrosis"] && links.kb["cystic_fibrosis"].length >= 1);
  assert.ok(links.protocols["acute-asthma-adult"] && links.protocols["acute-asthma-adult"].length >= 1);
  assert.ok(links.neo["bili"] && links.neo["bili"].length >= 1);
});

test("prep-lessons assignRedrawSteps: places up to 6 figures on best-matching distinct steps (max 1 per step)", () => {
  const { assignRedrawSteps } = PREP_LESSONS_PURE;
  const steps = [
    { tx: "Overview with an existing picture.", vis: { kind: "image", src: "a.webp", alt: "A" } },
    { tx: "Troponin and **ECG** criteria confirm acute coronary syndrome.", say: "Check ST elevation on ECG." },
    { tx: "Dual antiplatelet therapy and heparin anticoagulation." },
    { tx: "Primary PCI and door-to-balloon reperfusion targets." },
    { tx: "Secondary prevention with beta-blocker, ACE inhibitor, and statin." },
    { tx: "Echocardiography for left ventricular ejection fraction." },
    { tx: "Cardiac rehabilitation and smoking cessation counselling." },
  ];
  const figs = [
    { id: "f1", t: "Acute Coronary Syndrome ECG Algorithm", tg: ["ecg", "troponin", "stemi"] },
    { id: "f2", t: "Antiplatelet Therapy in ACS", tg: ["antiplatelet", "heparin"] },
    { id: "f3", t: "Primary PCI Reperfusion Timeline", tg: ["pci", "reperfusion"] },
    { id: "f4", t: "Post-MI Secondary Prevention", tg: ["statin", "beta blocker"] },
    { id: "f5", t: "Echocardiography LV Function Assessment", tg: ["echocardiography", "ejection fraction"] },
    { id: "f6", t: "Cardiac Rehabilitation Pathway", tg: ["rehabilitation", "smoking cessation"] },
    { id: "f7", t: "Seventh Figure Should Be Ignored", tg: ["overview"] },
  ];
  const res = assignRedrawSteps(steps, figs);
  assert.equal(res.all.length, 6, "capped at 6 figures");
  assert.equal(res.byStep[1][0].id, "f1", "matched step 1 by ECG/troponin");
  assert.equal(res.byStep[2][0].id, "f2", "matched step 2 by antiplatelet/heparin");
  assert.equal(res.byStep[3][0].id, "f3", "matched step 3 by PCI/reperfusion");
  assert.equal(res.byStep[4][0].id, "f4", "matched step 4 by secondary prevention");
  assert.equal(res.byStep[5][0].id, "f5", "matched step 5 by echocardiography");
  assert.equal(res.byStep[6][0].id, "f6", "matched step 6 by cardiac rehabilitation");
  assert.equal(res.byStep[0], undefined, "avoided step with existing image");
  for (const list of Object.values(res.byStep)) assert.equal(list.length, 1, "at most 1 figure per step");
  const shortRes = assignRedrawSteps(steps.slice(0, 2), figs);
  assert.equal(shortRes.all.length, 2, "never exceeds step count (max 1 per step)");
  assert.deepEqual(assignRedrawSteps([], figs), { byStep: {}, all: [] });
  assert.deepEqual(assignRedrawSteps(steps, []), { byStep: {}, all: [] });
});

test("every redraw figure link resolves to a gated signed bank path (client + server)", async () => {
  const KBFigure = require("../kb-figure.js");
  const RM = require("../remote-media.js");
  const links = JSON.parse(readFileSync(new URL("../kb/imglib/redraw-figures-links.json", import.meta.url), "utf8"));
  const figs = Object.values(links.figures);
  assert.ok(figs.length >= 500);

  // Load prep-bank-client.js in a clean VM context with a minted bank session
  resetBankGateMemory();
  const sess = await mintBankSession({ id: "fb:test-user" }, {});
  const clientCode = readFileSync(new URL("../prep-bank-client.js", import.meta.url), "utf8");
  const clientCtx = {
    window: {
      SMD_IDTOKEN: () => "tok-test",
      SMD_DEVICEID: () => "dev-test",
      fetch: async () => ({
        ok: true,
        status: 200,
        json: async () => sess,
      }),
    },
    fetch: async () => ({ ok: true, status: 200, json: async () => sess }),
    module: { exports: {} },
    Date, Math, Promise, Array, Object, String, Number, Error, encodeURIComponent,
  };
  clientCtx.window.window = clientCtx.window;
  Object.assign(clientCtx, { setTimeout, clearTimeout });
  vm.runInNewContext(clientCode, clientCtx);
  const PBC = clientCtx.module.exports;
  assert.ok(await PBC.ensureSession());

  const prevPBC = globalThis.PREP_BANK_CLIENT;
  const prevRM = globalThis.SMD_REMOTE_MEDIA;
  globalThis.PREP_BANK_CLIENT = PBC;
  globalThis.SMD_REMOTE_MEDIA = RM;
  try {
    for (const fig of figs) {
      const bp = KBFigure.gatedBankPath(fig.s);
      assert.ok(bp && bp.startsWith("figs-redraw/"), `${fig.id}: gatedBankPath returned ${bp}`);
      assert.equal(bankPath({ path: bp.split("/") }), bp, `${fig.id}: server bankPath accepts ${bp}`);
      assert.equal(classifyBankPath(bp), "gated", `${fig.id}: never public`);
      assert.equal(isGatedBankPath(bp), true, `${fig.id}: isGatedBankPath`);
      assert.equal(PBC.isGatedPath(fig.s), true, `${fig.id}: client isGatedPath`);
      assert.equal(PBC.isImagePath(fig.s), true, `${fig.id}: client isImagePath`);
      assert.equal(RM.key(fig.s, { isGated: RM.isGatedPath }), bp, `${fig.id}: remote-media key`);
      const attrs = KBFigure.imgAttrs(fig.s);
      assert.match(attrs, /^src="data:image\/gif;base64,/);
      assert.match(attrs, /data-kb-src="\/api\/prep\/bank\/figs-redraw\//);
      assert.match(attrs, /draggable="false"/);
    }

    // Verify full HMAC signing + server verifyImageQuery across representative figures from every book
    const seenBooks = new Set();
    for (const fig of figs) {
      const bp = KBFigure.gatedBankPath(fig.s);
      const book = bp.split("/")[1];
      if (seenBooks.has(book)) continue;
      seenBooks.add(book);
      const signed = PBC.signImageUrl(fig.s);
      const qIdx = signed.indexOf("?");
      assert.ok(qIdx > 0 && signed.indexOf("sig=") > qIdx, `${fig.id}: signImageUrl must append signature`);
      const sp = new URLSearchParams(signed.slice(qIdx + 1));
      const v = await verifyImageQuery({}, bp, sp);
      assert.equal(v.ok, true, `${fig.id}: server verifyImageQuery rejected signed path (${v.code})`);
      const exp = Number(sp.get("exp"));
      const now = Math.floor(Date.now() / 1000);
      assert.ok(exp > now && exp <= now + 310, `${fig.id}: signed URL TTL must stay <= 5 min`);
    }
    assert.ok(seenBooks.size >= 10, `checked multiple books, got ${seenBooks.size}`);
  } finally {
    if (prevPBC === undefined) delete globalThis.PREP_BANK_CLIENT; else globalThis.PREP_BANK_CLIENT = prevPBC;
    if (prevRM === undefined) delete globalThis.SMD_REMOTE_MEDIA; else globalThis.SMD_REMOTE_MEDIA = prevRM;
  }
});

test("anti-save guards: sw.js skips /api/prep/bank/, KBFigure.wire locks img, home.js strips signed URLs before storage", () => {
  // 1. Service worker never caches /api/prep/bank/ responses
  const swSrc = readFileSync(new URL("../sw.js", import.meta.url), "utf8");
  const listeners = {};
  const swCtx = {
    self: {
      location: { origin: "https://stewardmd.in" },
      registration: { showNotification: async () => {} },
      clients: { claim: async () => {}, matchAll: async () => [] },
      skipWaiting: () => {},
      addEventListener: (ev, fn) => { listeners[ev] = fn; },
    },
    caches: { keys: async () => [], open: async () => { throw new Error("must not open cache for /api/"); } },
    fetch: async () => { throw new Error("must not intercept /api/"); },
    URL, Array, Promise,
  };
  vm.runInNewContext(swSrc, swCtx);
  assert.equal(typeof listeners.fetch, "function");
  let responded = false;
  listeners.fetch({
    request: { method: "GET", url: "https://stewardmd.in/api/prep/bank/figs-redraw/anaesthesia/anae-0022-p115.webp?s=ps_1&exp=9999&sig=abc", mode: "no-cors", headers: { get: () => "" } },
    respondWith: () => { responded = true; },
  });
  assert.equal(responded, false, "sw.js must pass /api/prep/bank/ through without caching");

  // 2. KBFigure.wire sets draggable=false, touch-callout:none, user-select:none, and prevents contextmenu
  const KBFigure = require("../kb-figure.js");
  const listenersMap = new Map();
  const img = {
    tagName: "IMG",
    isConnected: true,
    complete: true,
    naturalWidth: 400,
    draggable: true,
    style: {},
    attrs: { src: "/api/prep/bank/figs-redraw/a/b.webp", "data-kb-src": "/api/prep/bank/figs-redraw/a/b.webp" },
    classList: { add() {}, remove() {}, contains() { return false; } },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(ev, fn) { if (!listenersMap.has(ev)) listenersMap.set(ev, []); listenersMap.get(ev).push(fn); },
  };
  const container = {
    addEventListener() {},
    querySelectorAll: () => [img],
  };
  KBFigure.wire(container, { selector: "img" });
  assert.equal(img.draggable, false);
  assert.equal(img.getAttribute("draggable"), "false");
  assert.equal(img.style.webkitTouchCallout, "none");
  assert.equal(img.style.userSelect, "none");
  let prevented = false;
  (listenersMap.get("contextmenu") || []).forEach((fn) => fn({ preventDefault: () => { prevented = true; } }));
  assert.equal(prevented, true, "contextmenu prevented on wired figure img");

  // 3. home.js strips signed URLs and blob URLs before saving thread/answers to MKS/localStorage
  const homeSrc = readFileSync(new URL("../home.js", import.meta.url), "utf8");
  const mClean = homeSrc.match(/var MAIK_BLANK_IMG = "[^"]+";\s*function maikCleanHtmlForStore\(h\) \{[\s\S]*?\n  \}/);
  assert.ok(mClean, "maikCleanHtmlForStore helper present in home.js");
  const cleanFn = new Function(mClean[0] + "; return maikCleanHtmlForStore;")();
  const dirty = '<div class="maik-rfigs"><button class="maik-rfig"><img class="maik-rfig-img" src="https://stewardmd.in/api/prep/bank/figs-redraw/a/b.webp?s=ps_123&exp=999999&sig=deadbeef" data-kb-src="https://stewardmd.in/api/prep/bank/figs-redraw/a/b.webp"></button></div>';
  const cleaned = cleanFn(dirty);
  assert.doesNotMatch(cleaned, /sig=/);
  assert.doesNotMatch(cleaned, /s=ps_123/);
  assert.match(cleaned, /src="data:image\/gif;base64,/);
  assert.match(cleaned, /data-kb-src="https:\/\/stewardmd\.in\/api\/prep\/bank\/figs-redraw\/a\/b\.webp"/);
  const dirtyBlob = '<img class="maik-rfig-img" src="blob:https://stewardmd.in/abc-123" data-kb-src="/api/prep/bank/figs-redraw/a/b.webp">';
  assert.doesNotMatch(cleanFn(dirtyBlob), /blob:/);

  // 4. Static checks: no Capacitor Share/Filesystem in image viewers; CSS anti-save present
  for (const vf of ["../image-library.js", "../prep-viewer.js", "../fig-viewer.js", "../image-zoom.js", "../kb-figure.js"]) {
    const s = readFileSync(new URL(vf, import.meta.url), "utf8");
    assert.equal(/Plugins\.Share|Plugins\.Filesystem/.test(s), false, `${vf} must not use Capacitor Share or Filesystem`);
  }
  assert.match(readFileSync(new URL("../image-viewer.css", import.meta.url), "utf8"), /-webkit-touch-callout:\s*none[\s\S]*user-select:\s*none/);
  assert.match(readFileSync(new URL("../image-library.css", import.meta.url), "utf8"), /\.igl-vimg\{[^}]*-webkit-touch-callout:none[^}]*user-select:none/);
});

test("client integration files stay ES5-clean (no let/const/arrow/class/template literals)", () => {
  const files = [
    "../image-library.js",
    "../kb-figure.js",
    "../prep-viewer.js",
    "../fig-viewer.js",
    "../image-zoom.js",
    "../lazy-boot.js",
    "../reasoning.js",
    "../kb-protocols.js",
    "../clinix.js",
    "../clinix-screens.js",
    "../prep-loader.js",
    "../prep.js",
    "../prep-lessons.js",
    "../prep-pyq.js",
    "../prep-flash.js",
    "../prep-imglearn.js",
    "../specialty-learn.js",
    "../specialty-bank.js",
    "../narke-loader.js",
    "../tokos-loader.js",
    "../ophthalmos-learn.js",
    "../ophthalmos-notes.js",
    "../ophthalmos-mcq.js",
    "../neo-flags.js",
    "../neo-hub.js",
    "../neo-bili.js",
    "../neo-scores.js",
    "../neo-growth.js",
    "../kb/ai/maik-figs.js",
  ];
  for (const rel of files) {
    const raw = readFileSync(new URL(rel, import.meta.url), "utf8");
    const stripped = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|[^:\\])\/\/.*$/gm, "$1")
      .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"/g, '""');
    assert.equal(/(?:^|[;{(\n,])\s*(?:let|const|class)\s+[A-Za-z_$]/.test(stripped), false, `${rel} contains let/const/class`);
    assert.equal(/=>|`/.test(stripped), false, `${rel} contains arrow function or template literal`);
  }
});

test("buildMatcher enforces semantic floors, lexical anchors, tagCosFloor, and subtype guards", () => {
  const unitVec = (dims) => {
    const v = new Float32Array(768);
    let sum = 0;
    for (const [i, val] of dims) sum += val * val;
    const mag = Math.sqrt(sum) || 1;
    for (const [i, val] of dims) v[i] = val / mag;
    return v;
  };
  const vecWithCos = (targetCos) => unitVec([[0, targetCos], [1, Math.sqrt(Math.max(0, 1 - targetCos * targetCos))]]);
  const basePlace = unitVec([[0, 1]]);
  const makeItems = () => [
    { id: "fig-mh", title: "Malignant Hyperthermia Crisis Algorithm", caption: "Dantrolene for malignant hyperthermia.", tags: ["malignant hyperthermia", "dantrolene"], system: "Anaesthesia", kind: "flowchart" },
    { id: "fig-gaba-a", title: "GABA-A Receptor Function and Anesthetic Modulation", caption: "Propofol and isoflurane potentiate GABA-A.", tags: ["gaba a", "propofol"], system: "Pharmacology", kind: "diagram" },
    { id: "fig-tall", title: "Evaluation of Tall Stature and Overgrowth Syndromes", caption: "Marfan and Sotos overgrowth workup.", tags: ["tall stature", "overgrowth"], system: "Paediatrics", kind: "flowchart" },
    { id: "fig-high-sem", title: "Novel Cardiac Preload Curve", caption: "Venous return intersection.", tags: ["guyton"], system: "Cardiology", kind: "chart" },
    { id: "fig-mid-sem", title: "Psoriasis Vulgaris Pathogenesis", caption: "IL-23/Th17 plaques.", tags: ["psoriasis"], system: "Dermatology", kind: "diagram" },
    { id: "fig-tag-trap", title: "Optic Atrophy in Pituitary Macroadenoma", caption: "Chiasmal compression.", tags: ["optic atrophy"], system: "Eye", kind: "diagram" },
  ];
  const items = makeItems();
  const figVecs = new Float32Array(items.length * 768);
  figVecs.set(vecWithCos(0.80), 0 * 768);
  figVecs.set(vecWithCos(0.79), 1 * 768);
  figVecs.set(vecWithCos(0.80), 2 * 768);
  figVecs.set(vecWithCos(0.84), 3 * 768);
  figVecs.set(vecWithCos(0.79), 4 * 768);
  figVecs.set(vecWithCos(0.65), 5 * 768);

  const { matchTargetScored } = buildMatcher(items, { figVecs, semFloor: 0.77, highSemFloor: 0.82, tagCosFloor: 0.72 });

  // Malignant hyperthermia is exempt from cancer gate when target is malignant hyperthermia
  const mhHits = matchTargetScored(["General Anaesthetics and Malignant Hyperthermia"], "pharmacology", 4, basePlace, "General anaesthetics Dantrolene malignant hyperthermia");
  assert.ok(mhHits.some((h) => h.id === "fig-mh"), "malignant hyperthermia allowed on pharmacology anaesthesia target");

  // GABA-A must not match GABA-B; tall stature must not match short stature
  const gabaBHits = matchTargetScored(["GABA-B receptor encephalitis"], "neurology", 4, basePlace, "GABA-B receptor autoimmune encephalitis");
  assert.equal(gabaBHits.some((h) => h.id === "fig-gaba-a"), false, "GABA-A blocked on GABA-B target");
  const shortHits = matchTargetScored(["Constitutional Delay vs Familial Short Stature"], "paediatrics", 4, basePlace, "Short stature constitutional delay");
  assert.equal(shortHits.some((h) => h.id === "fig-tall"), false, "tall stature blocked on short stature target");

  // High cosine (>= 0.82) passes without verbatim title word, mid cosine [0.77, 0.82) needs anchor word
  const guytonNoWord = matchTargetScored(["Cardiac function curve"], "cardiology", 4, basePlace, "Right atrial pressure venous return equilibrium");
  assert.ok(guytonNoWord.some((h) => h.id === "fig-high-sem"), "high cosine (>= 0.82) matches semantically without verbatim word");
  const dermNoWord = matchTargetScored(["Seborrheic dermatitis"], "dermatology", 4, basePlace, "Malassezia cradle cap scalp erythema");
  assert.equal(dermNoWord.some((h) => h.id === "fig-mid-sem"), false, "mid cosine (< 0.82) rejected without lexical anchor");
  const dermWithWord = matchTargetScored(["Plaque Psoriasis Management"], "dermatology", 4, basePlace, "Psoriasis vulgaris plaque biologics");
  assert.ok(dermWithWord.some((h) => h.id === "fig-mid-sem"), "mid cosine matches when lexical anchor appears");

  // tagScore hit below tagCosFloor (0.65 < 0.72) is rejected
  const trapHits = matchTargetScored(["Wolfram syndrome"], "eye", 4, basePlace, "Wolfram syndrome diabetes insipidus optic atrophy deafness");
  assert.equal(trapHits.some((h) => h.id === "fig-tag-trap"), false, "tag trap below tagCosFloor rejected");
});

test("buildMatcher never places two versions of the same figure and prefers v2 over v1", () => {
  const v1 = {
    id: "rdf-anae-0022-p115",
    title: "Model for Improvement and PDSA Cycle",
    system: "Anaesthesia",
    tags: ["pdsa cycle", "model for improvement", "quality improvement"],
    version: 1,
  };
  const v2 = {
    id: "rdf-anae-0022-p115-v2",
    title: "Model for Improvement and PDSA Cycle",
    system: "Anaesthesia",
    tags: ["pdsa cycle", "model for improvement", "quality improvement"],
    version: 2,
    v1: "rdf-anae-0022-p115",
  };
  const v1AltTitle = {
    id: "rdf-other-01",
    title: "PDSA Quality Improvement Cycle",
    system: "Anaesthesia",
    tags: ["pdsa cycle", "quality improvement", "clinical audit"],
    version: 1,
  };
  const v2AltTitle = {
    id: "rdf-other-01-v2",
    title: "Plan Do Study Act Cycle Overview",
    system: "Anaesthesia",
    tags: ["pdsa cycle", "quality improvement", "clinical audit"],
    version: 2,
    v1: "rdf-other-01",
  };
  const soloV1 = {
    id: "rdf-solo-01",
    title: "Clinical Audit Loop",
    system: "Anaesthesia",
    tags: ["clinical audit", "pdsa cycle"],
    version: 1,
  };

  assert.equal(figureVersion(v1), 1);
  assert.equal(figureVersion(v2), 2);
  assert.equal(figureBaseId(v1), "rdf-anae-0022-p115");
  assert.equal(figureBaseId(v2), "rdf-anae-0022-p115");
  assert.equal(figureVersion({ id: "rdf-x-v2" }), 2);
  assert.equal(figureBaseId({ id: "rdf-x-v2" }), "rdf-x");
  assert.equal(figureBaseId({ id: "rdf-x-g", v1: "rdf-x" }), "rdf-x");
  assert.equal(figureLinkPriority({ id: "rdf-x-v2", version: 2 }), 3);
  assert.equal(figureLinkPriority({ id: "rdf-x", version: 1 }), 2);
  assert.equal(figureLinkPriority({ id: "rdf-x-g", version: 2, v1: "rdf-x" }), 1);

  const gDrawing = {
    id: "rdf-anae-0022-p115-g",
    title: "Model for Improvement and PDSA Cycle",
    system: "Anaesthesia",
    tags: ["pdsa cycle", "model for improvement", "quality improvement"],
    version: 2,
    v1: "rdf-anae-0022-p115",
  };
  const photoPrem = {
    id: "rdf-photo-01",
    title: "PDSA Audit Photo",
    system: "Anaesthesia",
    tags: ["pdsa cycle", "clinical audit"],
    version: 1,
    kind: "clinical_photo",
  };
  const photoGem = {
    id: "rdf-photo-01-g",
    title: "PDSA Audit Photo",
    system: "Anaesthesia",
    tags: ["pdsa cycle", "clinical audit"],
    version: 2,
    v1: "rdf-photo-01",
    kind: "clinical_photo",
  };

  const { matchTarget } = buildMatcher([v1, gDrawing, v2, v1AltTitle, v2AltTitle, soloV1, photoGem, photoPrem]);
  const hits = matchTarget(["PDSA Cycle and Clinical Audit"], "anaesthesia", 6);
  assert.deepEqual(new Set(hits), new Set(["rdf-anae-0022-p115-v2", "rdf-other-01-v2", "rdf-solo-01", "rdf-photo-01"]));
  assert.equal(hits.length, 4);
  assert.equal(hits.includes("rdf-anae-0022-p115"), false, "v1 excluded when v2 matches");
  assert.equal(hits.includes("rdf-anae-0022-p115-g"), false, "-g excluded when -v2 matches");
  assert.equal(hits.includes("rdf-photo-01-g"), false, "-g photo excluded when PHOTO_PREMIUM matches");
  assert.equal(hits.includes("rdf-other-01"), false, "v1 excluded even with a distinct title when v2 matches");
});

test("redraw-figures-links.json never links a -g alternate when a premium sibling exists", () => {
  // imgbank8: the no-orphans rule is gone. A figure with no acceptable place stays out of the pages
  // (still in the Image Library and Ask MaiK), so "every figure is placed" is deliberately NOT asserted any more.
  const bank = JSON.parse(readFileSync(new URL("../kb/imglib/redraw-figures.json", import.meta.url), "utf8")).items.filter((f) => !f.libraryOnly);
  const links = JSON.parse(readFileSync(new URL("../kb/imglib/redraw-figures-links.json", import.meta.url), "utf8"));
  const pairDrawing = new Set(bank.filter((f) => f.version === 1 && f.kind === "diagram").map((f) => f.id));   // v1 drawing kept beside its v2 photo
  for (const id of Object.keys(links.figures)) {
    if (id.endsWith("-g") && !pairDrawing.has(id)) {
      const base = id.slice(0, -2);
      assert.equal(bank.some((f) => f.id === base || f.id === base + "-v2"), false, `${id} must not be linked when a premium sibling exists`);
    }
  }
});

// ---- imgbank8 Phase 2: placement safety rules -------------------------------------------------------------------------------------

const unitVec8 = (pairs) => {
  const v = new Float32Array(768);
  let sum = 0;
  for (const [, val] of pairs) sum += val * val;
  const mag = Math.sqrt(sum) || 1;
  for (const [i, val] of pairs) v[i] = val / mag;
  return v;
};
const vecWithCos8 = (c) => unitVec8([[0, c], [1, Math.sqrt(Math.max(0, 1 - c * c))]]);
const placeVec8 = unitVec8([[0, 1]]);
// A bank padded with unrelated figures so that rare words get a realistic idf (the real bank has 8,000+ cards).
const padBank = (items) => {
  const out = items.slice();
  for (let i = 0; i < 400; i++) out.push({ id: "pad-" + i, title: "Padding card " + i, caption: "Filler " + i + ".", tags: ["padding " + i], system: "Medicine", kind: "diagram" });
  return out;
};

test("imgbank8: isDiagnosticFigure covers photos, histology, ECG and untyped imaging, not drawings", () => {
  assert.equal(isDiagnosticFigure({ kind: "clinical_photo", title: "x" }), true);
  assert.equal(isDiagnosticFigure({ kind: "microscopy", title: "x" }), true);
  assert.equal(isDiagnosticFigure({ kind: "ecg_tracing", title: "x" }), true);
  assert.equal(isDiagnosticFigure({ kind: "other", title: "Chest X-ray in pneumonia" }), true);
  assert.equal(isDiagnosticFigure({ kind: "other", title: "Flow of care" }), false);
  assert.equal(isDiagnosticFigure({ kind: "flowchart", title: "ECG interpretation algorithm" }), false);
  assert.equal(isDiagnosticFigure({ kind: "diagram", title: "Histopathology of acantholysis" }), false);
});

test("imgbank8: a diagnostic image is placed on a disease page only when it names THAT disease or a synonym", () => {
  const items = padBank([
    { id: "scab", title: "Scabies burrows in an infant", caption: "Crusted papules and burrows on the palm of an infant.", alt: "Clinical photo showing scabies in an infant.", tags: ["scabies", "burrows", "sarcoptes scabiei"], system: "Dermatology", kind: "clinical_photo" },
    { id: "facial", title: "Facial skin condition", caption: "Red facial plaques.", alt: "Clinical photo showing facial skin condition.", tags: ["facial skin condition", "plaques"], system: "Dermatology", kind: "clinical_photo" },
    { id: "lookalike", title: "Erythematous scaly plaques on the elbow", caption: "Plaques that resemble granuloma faciale but are psoriasis.", alt: "Clinical photo showing plaques.", tags: ["psoriasis", "plaques"], system: "Dermatology", kind: "clinical_photo" },
    { id: "drawn", title: "Scabies life cycle", caption: "Mite life cycle.", tags: ["scabies", "mite"], system: "Dermatology", kind: "diagram" },
  ]);
  const figVecs = new Float32Array(items.length * 768);
  for (let i = 0; i < 4; i++) figVecs.set(vecWithCos8(0.95), i * 768); // the 4 real figures are near-perfect cosine matches, so only the name rule can stop them (padding stays at cosine 0)
  const { matchTargetScored } = buildMatcher(items, { figVecs });
  const gated = (id, aliases) => ({ bucket: "kb", id, diagGate: true, aliases });
  const hit = (phrases, meta) => matchTargetScored(phrases, "dermatology", 12, placeVec8, phrases.join(". "), meta).map((h) => h.id);

  // infantile scabies photo must not land on infantile acropustulosis
  assert.equal(hit(["Infantile acropustulosis"], gated("infantile_acropustulosis")).includes("scab"), false);
  // but it does land on the scabies page, and on a synonym alias
  assert.equal(hit(["Scabies"], gated("scabies")).includes("scab"), true);
  assert.equal(hit(["Sarcoptes scabiei infestation", "Scabies"], gated("scabies")).includes("scab"), true);
  // "Facial skin condition" names nothing: it is not placed on granuloma faciale
  assert.equal(hit(["Granuloma faciale"], gated("granuloma_faciale")).includes("facial"), false);
  // a look-alike mentioned only in a caption sentence about resemblance is not a match
  assert.equal(hit(["Granuloma faciale"], gated("granuloma_faciale")).includes("lookalike"), false);
  assert.equal(hit(["Psoriasis"], gated("psoriasis")).includes("lookalike"), true, "title/tags naming the disease still match");
  // the rule also applies to NORMAL matches (cosine 0.95 above), and never touches drawings
  assert.equal(hit(["Scabies"], gated("scabies")).includes("drawn"), true);
  assert.equal(hit(["Infantile acropustulosis"], gated("infantile_acropustulosis")).includes("drawn"), true, "drawings are not diagnostic images");
  // exempt places (gallery, protocol, no gate) keep today's behaviour
  assert.equal(hit(["Infantile acropustulosis"], { bucket: "atlases", id: "derm", diagGate: false }).includes("scab"), true);
});

test("imgbank8: figureNamesPlace uses title, alt and tags, and ignores differential and look-alike caption sentences", () => {
  const sets = figureNameSets({ title: "Plaque on the arm", alt: "", tags: ["lichen planus"], caption: "Often mistaken for something else. It mimics psoriasis closely. Shows nummular eczema." });
  assert.equal(figureNamesPlace(sets, splitSubPhrases(["Lichen planus"])), true, "tag names the disease");
  assert.equal(figureNamesPlace(sets, splitSubPhrases(["Psoriasis"])), false, "mimic sentence is a differential, not a name");
  assert.equal(figureNamesPlace(sets, splitSubPhrases(["Nummular eczema"])), true, "a plain caption sentence names it");
  assert.equal(figureNamesPlace(sets, splitSubPhrases([])), false, "a place with no name never accepts a diagnostic image");
  // Phase 3 tightenings: modifier-only fragments, later single-word fragments, and subtype numerals
  assert.equal(figureNamesPlace(figureNameSets({ title: "Drug-induced acneiform eruption", alt: "", tags: ["drug-induced"], caption: "Steroid acne." }), splitSubPhrases(["Drug-induced and cutaneous lupus"])), false, "modifier-only split fragment never counts");
  assert.equal(figureNamesPlace(figureNameSets({ title: "Granular corneal dystrophy histology", alt: "", tags: ["granular corneal dystrophy"], caption: "Hyaline deposits." }), splitSubPhrases(["Reis-Bucklers corneal dystrophy", "granular corneal dystrophy type 3"])), false, "type 3 qualifier is preserved so plain granular dystrophy is rejected");
  assert.equal(figureNamesPlace(figureNameSets({ title: "Myopia with retinal degeneration", alt: "", tags: ["retinal degeneration"], caption: "" }), splitSubPhrases(["Pterygium and degenerations"])), false, "later one-word fragment never counts");
});

test("imgbank8: fallback needs a shared specific term AND a cosine near the normal floor", () => {
  assert.ok(FALLBACK_COS_FLOOR >= 0.68 && FALLBACK_COS_FLOOR <= 0.72, "fallback floor sits just under the normal 0.72 tag floor");
  const items = padBank([
    { id: "scabies-infant", title: "Infant scabies", caption: "Burrows.", tags: ["infant scabies", "burrows"], system: "Dermatology", kind: "clinical_photo" },
    { id: "facial", title: "Facial skin condition", caption: "Plaques.", tags: ["facial skin condition"], system: "Dermatology", kind: "clinical_photo" },
    { id: "villi", title: "Swollen villi in proximal ileum", caption: "Villous oedema.", tags: ["swollen villi", "proximal ileum", "oedema"], system: "Gastroenterology", kind: "microscopy" },
    { id: "forceps", title: "Fenestrated Surgical Forceps", caption: "Instrument.", tags: ["fenestrated forceps", "surgical instrument"], system: "Surgery", kind: "clinical_photo" },
    { id: "ltp", title: "Effect of Isoflurane on Long-Term Potentiation", caption: "LTP abolished.", tags: ["isoflurane", "long-term potentiation", "hippocampus"], system: "Anaesthesia", kind: "chart" },
    { id: "arteries", title: "Arteries of the lower limb", caption: "Limb arteries.", tags: ["limb arteries", "femoral artery"], system: "Anatomy", kind: "anatomy" },
    { id: "nails", title: "Foot with nail deformities", caption: "Nails.", tags: ["nail deformities", "foot"], system: "Orthopaedics and Rheumatology", kind: "clinical_photo" },
    { id: "gut", title: "Histology of intestinal tissue", caption: "Tissue.", tags: ["intestinal tissue", "histology"], system: "Gastroenterology", kind: "microscopy" },
    { id: "pericard", title: "Pericardial tamponade", caption: "Tamponade relieved by pericardial window.", tags: ["tamponade physiology"], system: "Cardiology", kind: "diagram" },
    { id: "cholinergic", title: "Cholinergic control of inflammation", caption: "Vagus nerve signaling.", tags: ["cholinergic"], system: "Dermatology", kind: "diagram" },
  ]);
  const places = [
    { id: "infantile_acropustulosis", phrases: ["Infantile acropustulosis"], sys: "dermatology", text: "Infantile acropustulosis. Recurrent itchy pustules on the palms and soles of infants." },
    { id: "granuloma_faciale", phrases: ["Granuloma faciale"], sys: "dermatology", text: "Granuloma faciale. Red-brown facial plaques with prominent follicles." },
    { id: "osce.nephrotic.oedema_exam", phrases: ["Nephrotic syndrome oedema examination"], sys: "nephrology", text: "Examine oedema in nephrotic syndrome." },
    { id: "oph-pachymetry", phrases: ["Pachymetry"], sys: "ophthalmology", text: "Pachymetry measures corneal thickness." },
    { id: "anti_ampa_receptor_encephalitis", phrases: ["Anti-AMPA receptor encephalitis"], sys: "neurology", text: "Limbic encephalitis with antibodies to the AMPA receptor; hippocampus involvement; amnesia." },
    { id: "common-carotid", phrases: ["Common carotid artery"], sys: "anatomy", text: "Common carotid artery branches." },
    { id: "ort-ctev", phrases: ["Congenital talipes equinovarus"], sys: "orthopaedics", text: "CTEV clubfoot. Foot deformity in newborns." },
    { id: "gastric_neoplasms", phrases: ["Gastric neoplasms"], sys: "gastroenterology", text: "Gastric neoplasms. Tissue from stomach tumours." },
    { id: "pericardial-window", phrases: ["Pericardial window"], sys: "cardiology", text: "Pericardial window procedure." },
    { id: "cholinergic_urticaria", phrases: ["Cholinergic urticaria"], sys: "dermatology", text: "Cholinergic urticaria triggered by heat." },
  ];
  // Every wrong example sits at cosine 0.90, far above the floor: only the shared-term rule may reject it.
  const run = (figId, placeId, cos) => {
    const m = buildMatcher(items, { figVecs: (() => { const v = new Float32Array(items.length * 768); items.forEach((_, i) => v.set(vecWithCos8(cos), i * 768)); return v; })() });
    const figIdx = items.findIndex((f) => f.id === figId);
    const pl = places.filter((p) => !placeId || p.id === placeId);
    const pcs = pl.map((p) => ({ ctx: m.buildTargetContext(p.phrases, p.sys, p.text, { bucket: "kb", id: p.id, diagGate: false }), bucketBoost: 0 }));
    const pv = new Float32Array(pl.length * 768);
    pl.forEach((_, i) => pv.set(placeVec8, i * 768));
    return m.scoreFallbackFor(figIdx, pcs, pv).map((c) => pl[c.placeIdx].id);
  };
  assert.deepEqual(run("scabies-infant", "infantile_acropustulosis", 0.90), [], "infant scabies photo is not put on infantile acropustulosis");
  assert.deepEqual(run("facial", "granuloma_faciale", 0.90), [], "'Facial skin condition' is not put on granuloma faciale");
  assert.deepEqual(run("villi", "osce.nephrotic.oedema_exam", 0.90), [], "swollen villi are not put on the nephrotic oedema station");
  assert.deepEqual(run("forceps", "oph-pachymetry", 0.90), [], "surgical forceps are not put on a pachymetry lesson");
  assert.deepEqual(run("ltp", "anti_ampa_receptor_encephalitis", 0.90), [], "isoflurane LTP graph is not put on AMPA receptor encephalitis (hippocampus is only in the page text)");
  assert.deepEqual(run("arteries", "common-carotid", 0.90), [], "limb arteries are not put on the common carotid lesson");
  assert.deepEqual(run("nails", "ort-ctev", 0.90), [], "nail deformities are not put on CTEV");
  assert.deepEqual(run("gut", "gastric_neoplasms", 0.90), [], "intestinal tissue is not put on gastric neoplasms");
  assert.deepEqual(run("cholinergic", "cholinergic_urticaria", 0.90), [], "shared single word without naming the place is rejected by fallback");
  // A real shared specific term + place name passes, but only at or above the floor.
  assert.deepEqual(run("pericard", "pericardial-window", 0.75), ["pericardial-window"], "shared specific term + cosine above floor is kept");
  assert.deepEqual(run("pericard", "pericardial-window", FALLBACK_COS_FLOOR + 0.001), ["pericardial-window"], "just above the floor is kept");
  assert.deepEqual(run("pericard", "pericardial-window", FALLBACK_COS_FLOOR - 0.02), [], "below the floor is dropped even with a shared term");
});

test("imgbank8: the fallback never evicts a figure that matched normally and leaves unplaceable figures off the pages", () => {
  const fs = require("node:fs");
  const os = require("node:os");
  const pathMod = require("node:path");
  const root = fs.mkdtempSync(pathMod.join(os.tmpdir(), "redraw-links-"));
  try {
    fs.mkdirSync(pathMod.join(root, "kb/imglib"), { recursive: true });
    const items = padBank([
      { id: "A", title: "Pericardial effusion on echocardiography", caption: "Echo-free space around the heart.", tags: ["pericardial effusion"], system: "Cardiology", kind: "diagram" },
      { id: "B", title: "Pericardial tamponade", caption: "Relieved by pericardial window.", tags: ["tamponade physiology"], system: "Cardiology", kind: "diagram" },
      { id: "C", title: "Mitral stenosis", caption: "Valve.", tags: ["valve gradient study"], system: "Cardiology", kind: "diagram" },
    ]);
    fs.writeFileSync(pathMod.join(root, "kb/imglib/redraw-figures.json"), JSON.stringify({ items }));
    const mk = (id, phrases, text) => ({ bucket: "kb", id, phrases, embedText: text, sysHint: null, label: id });
    const places = [
      mk("P1", ["Pericardial effusion"], "Pericardial effusion tamponade pericardial tamponade"),
      mk("P2", ["Pericardial effusion"], "Pericardial effusion"),
      mk("P3", ["Pericardial window"], "Pericardial window"),
    ];
    const out = buildRedrawLinks(root, { places, maxPerPlace: 1 });
    assert.deepEqual(out.kb.P1, ["A"], "A stays on P1: the fallback did not push it out");
    assert.deepEqual(out.kb.P2, ["A"], "A stays on P2");
    assert.deepEqual(out.kb.P3, ["B"], "B takes only a free slot with a shared specific term");
    assert.equal(out._fallbackCount, 1);
    assert.equal(Object.keys(out.figures).includes("C"), false, "C shares no specific term with any place: it is not placed");
    assert.ok(out._unplacedCount >= 1, "unplaced figures are counted, not forced onto a page");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
