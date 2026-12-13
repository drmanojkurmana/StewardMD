/* Node verification runner for BugCompass (plan §9.1 T1-T16 + art/UI smoke + ES5 check).
 * Run: node scripts/test-bug-compass.mjs */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeVmContext() {
  const lsMap = new Map();
  const makeEl = (tag) => ({
    tagName: String(tag || "div").toUpperCase(),
    id: "",
    className: "",
    innerHTML: "",
    textContent: "",
    style: {},
    children: [],
    classList: {
      _set: new Set(),
      add(c) { this._set.add(c); },
      remove(c) { this._set.delete(c); },
      toggle(c, on) { if (on === undefined) { if (this._set.has(c)) this._set.delete(c); else this._set.add(c); } else if (on) this._set.add(c); else this._set.delete(c); },
      contains(c) { return this._set.has(c); }
    },
    setAttribute() {},
    getAttribute() { return null; },
    removeAttribute() {},
    appendChild(ch) { this.children.push(ch); return ch; },
    addEventListener() {},
    removeEventListener() {},
    querySelector(sel) {
      if (sel === "#bcArmouryResults" || sel === "#bcScopeList" || sel === "#bcSettingsTopWrap") {
        if (!this._subEls) this._subEls = {};
        if (!this._subEls[sel]) this._subEls[sel] = makeEl("div");
        return this._subEls[sel];
      }
      return null;
    },
    querySelectorAll() { return []; },
    closest() { return null; },
    contains() { return false; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() {}
  });
  const byId = new Map();
  const doc = {
    body: makeEl("body"),
    head: makeEl("head"),
    documentElement: makeEl("html"),
    createElement: (t) => {
      const el = makeEl(t);
      const origSet = el.setAttribute.bind(el);
      el.setAttribute = (k, v) => { if (k === "id") { el.id = v; byId.set(v, el); } origSet(k, v); };
      return el;
    },
    getElementById: (id) => byId.get(id) || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: () => {},
    dispatchEvent: () => true
  };
  const origAppend = doc.body.appendChild.bind(doc.body);
  doc.body.appendChild = (ch) => { if (ch && ch.id) byId.set(ch.id, ch); return origAppend(ch); };
  const ctx = {
    console,
    setTimeout,
    clearTimeout,
    URLSearchParams,
    CustomEvent: class CustomEvent { constructor(t, d) { this.type = t; this.detail = d && d.detail; } },
    navigator: {},
    location: { search: "" },
    localStorage: {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => lsMap.set(k, String(v)),
      removeItem: (k) => lsMap.delete(k)
    },
    document: doc,
    requestAnimationFrame: (fn) => fn(),
    matchMedia: () => ({ matches: false }),
    fetch: async (url) => {
      if (String(url).indexOf("antibiogram.json") !== -1) {
        const body = fs.readFileSync(path.join(ROOT, "kb/antibiogram/antibiogram.json"), "utf8");
        return { ok: true, status: 200, json: async () => JSON.parse(body) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  return ctx;
}

const g = makeVmContext();
const loadFile = (rel) => {
  const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
  vm.runInContext(code, g, { filename: rel });
};

loadFile("antibiogram-rules.js");
loadFile("antibiogram-store.js");
loadFile("antibiogram-flags.js");
loadFile("antibiogram.js");
loadFile("bug-compass-safety.js");
loadFile("bug-compass-engine.js");
loadFile("bug-compass-art.js");
loadFile("bug-compass-ui.js");

const abgJson = JSON.parse(fs.readFileSync(path.join(ROOT, "kb/antibiogram/antibiogram.json"), "utf8"));
g.ABG_STORE._set(abgJson);

const S = g.BC_SAFETY;
const E = g.BC_ENGINE;
const A = g.BC_ART;
const U = g.BC_UI;
const DATA = g.ABG._data;

let fails = 0;
function test(name, fn) {
  try {
    fn();
    console.log("PASS " + name);
  } catch (err) {
    fails++;
    console.error("FAIL " + name + ": " + (err && err.stack ? err.stack : err));
  }
}

/* T1: No orphan ids in any table */
test("T1 no orphan ids in any table (47 COVERAGE rows, 23 COLS, SUB_TARGETS)", () => {
  const colIds = new Set(DATA.COLS.map((c) => c.id));
  const subIds = new Set(Object.keys(S.SUB_TARGETS));
  const validTargets = new Set([...colIds, ...subIds]);
  assert.equal(DATA.COVERAGE.length, 47, "47 COVERAGE rows expected");
  for (const row of DATA.COVERAGE) {
    assert.ok(S.META[row.agent], "META missing row: " + row.agent);
  }
  const validDrugs = new Set(Object.keys(S.BY_ID));
  assert.equal(validDrugs.size, 47, "47 unique drug ids");

  for (const sd of S.SITE_DISQUALIFIERS) {
    for (const d of sd.drugs) assert.ok(validDrugs.has(d), "Orphan drug in SITE_DISQUALIFIERS: " + d);
    for (const s of sd.sites) assert.ok(S.SITES.some((x) => x.id === s), "Orphan site: " + s);
  }
  for (const ci of S.CLINICAL_INVALIDATIONS) {
    for (const d of ci.drugs) assert.ok(validDrugs.has(d), "Orphan drug in CLINICAL_INVALIDATIONS: " + d);
    if (ci.targets !== "*") {
      for (const t of ci.targets) assert.ok(validTargets.has(t), "Orphan target in CLINICAL_INVALIDATIONS: " + t);
    }
  }
  for (const syn of S.SYNERGY_RECORDS) {
    for (const d of syn.drugs) assert.ok(validDrugs.has(d), "Orphan drug in SYNERGY_RECORDS: " + d);
    for (const t of syn.targets) assert.ok(validTargets.has(t), "Orphan target in SYNERGY_RECORDS: " + t);
  }
  for (const stKey of Object.keys(S.SUB_TARGETS)) {
    const st = S.SUB_TARGETS[stKey];
    assert.ok(colIds.has(st.parent), "Orphan parent in SUB_TARGETS: " + st.parent);
    for (const d of Object.keys(st.overrides)) assert.ok(validDrugs.has(d), "Orphan drug in SUB_TARGETS override: " + d);
  }
  for (const k of Object.keys(S.ORG_MAP)) {
    assert.ok(colIds.has(k), "Orphan key in ORG_MAP: " + k);
  }
});

/* T2: Local gate 25% (n=120) -> ceftriaxone not_expected for ecoli; ceftriaxone + metronidazole not #1 */
test("T2 local gate 25% (n=120) downgrades ceftriaxone on E. coli and demotes cro+mtz", () => {
  const ctx = {
    site: "intra_abdominal",
    scope: "india",
    useLocal: true,
    localOverride: {
      "ecoli|ceftriaxone": { s: 25, n: 120, period: "2025" },
      "ecoli|meropenem": { s: 82, n: 120, period: "2025" }
    }
  };
  const r = E.resolve("ceftriaxone", "ecoli", ctx);
  assert.equal(r.status, "not_expected");
  assert.ok(r.reasons.includes("local_low"));

  const army = E.rank([{ id: "ecoli", must: true }, { id: "bfrag", must: true }], ctx);
  assert.ok(army.candidates.length > 0);
  const top = army.candidates[0];
  assert.notEqual(top.drugIds.slice().sort().join("+"), "ceftriaxone+metronidazole");
});

/* T3: Local gate 88% (n=120) -> ceftriaxone + metronidazole outranks meropenem; meropenem is King + Royal Guard */
test("T3 local 88% (n=120) lets ceftriaxone+metronidazole outrank King Meropenem (Royal Guard)", () => {
  const ctx = {
    site: "intra_abdominal",
    scope: "india",
    useLocal: true,
    localOverride: {
      "ecoli|ceftriaxone": { s: 88, n: 120, period: "2025" },
      "ecoli|meropenem": { s: 95, n: 120, period: "2025" },
      "ecoli|piptazo": { s: 55, n: 120, period: "2025" },
      "ecoli|ertapenem": { s: 62, n: 120, period: "2025" },
      "ecoli|amoxiclav": { s: 40, n: 120, period: "2025" },
      "ecoli|ampsulbactam": { s: 35, n: 120, period: "2025" },
      "ecoli|tigecycline": { s: 85, n: 120, period: "2025" },
      "ecoli|cefepime": { s: 60, n: 120, period: "2025" }
    }
  };
  const army = E.rank([{ id: "ecoli", must: true }, { id: "bfrag", must: true }], ctx);
  const croMtzIdx = army.candidates.findIndex((c) => c.drugIds.slice().sort().join("+") === "ceftriaxone+metronidazole");
  const meroIdx = army.candidates.findIndex((c) => c.drugIds.join("+") === "meropenem");
  assert.ok(croMtzIdx !== -1, "ceftriaxone+metronidazole present");
  assert.ok(meroIdx !== -1, "meropenem present");
  assert.ok(croMtzIdx < meroIdx, "ceftriaxone+metronidazole outranks meropenem");
  const mero = army.candidates[meroIdx];
  assert.equal(mero.title, "King");
  assert.equal(mero.royalGuard, true);
});

/* T4: n = 18 -> no downgrade, warning present */
test("T4 n=18 prevents downgrade and emits low-n warning", () => {
  const ctx = {
    site: "general",
    scope: "india",
    useLocal: true,
    localOverride: {
      "ecoli|ceftriaxone": { s: 20, n: 18, period: "2025" }
    }
  };
  const r = E.resolve("ceftriaxone", "ecoli", ctx);
  assert.equal(r.status, "expected", "must not downgrade when n < 30");
  assert.ok(r.localWarning && /18/.test(r.localWarning), "warning mentions low n");
});

/* T5: Clean single Watch drug outranks aminoglycoside-containing Access pair with equal coverage */
test("T5 clean single Watch drug outranks aminoglycoside-containing Access pair with equal coverage", () => {
  const ctx = { site: "general", scope: "india", useLocal: false, abgDataOn: false };
  const army = E.rank([{ id: "efaecalis", must: true }, { id: "ecoli", must: true }], ctx);
  const piptazoIdx = army.candidates.findIndex((c) => c.drugIds.join("+") === "piptazo");
  const ampGentIdx = army.candidates.findIndex((c) => c.drugIds.slice().sort().join("+") === "ampicillin+gentamicin");
  assert.ok(piptazoIdx !== -1 && ampGentIdx !== -1);
  assert.ok(piptazoIdx < ampGentIdx, "Pip-Taz (Watch, non-nephrotoxic) outranks Amp+Gent (Access, nephrotoxic)");
});

/* T6: escappm + ceftriaxone -> not_expected */
test("T6 escappm + ceftriaxone -> not_expected regardless of grid", () => {
  const r = E.resolve("ceftriaxone", "escappm", { site: "general" });
  assert.equal(r.status, "not_expected");
  assert.ok(r.reasons.includes("ampc"));
});

/* T7: Daptomycin, MRSA, pneumonia -> contraindicated_at_site */
test("T7 daptomycin + MRSA + pneumonia -> contraindicated_at_site", () => {
  const r = E.resolve("daptomycin", "mrsa", { site: "pneumonia" });
  assert.equal(r.status, "contraindicated_at_site");
  assert.ok(r.reasons.includes("site_surfactant"));
});

/* T8: cre_mbl: ceftazidime_avibactam alone not_expected; caz-avi + aztreonam expected, Synergistic, allowed */
test("T8 cre_mbl: CAZ-AVI alone fails; CAZ-AVI + aztreonam expected and Synergistic", () => {
  const alone = E.resolve("ceftazidime_avibactam", "cre_mbl", { site: "general" });
  assert.equal(alone.status, "not_expected");

  const haz = E.hazards(["ceftazidime_avibactam", "aztreonam"], ["cre_mbl"]);
  assert.equal(haz.hardExcludes.length, 0, "allowed through double beta-lactam exclusion");
  assert.equal(haz.synergies.length, 1);

  const u = E.union(["ceftazidime_avibactam", "aztreonam"], "cre_mbl", { site: "general" });
  assert.equal(u.status, "expected");
  assert.equal(u.synergy.label, "Synergistic");

  const army = E.rank([{ id: "cre_mbl", must: true }], { site: "general", useLocal: false });
  const squad = army.candidates.find((c) => c.drugIds.slice().sort().join("+") === "aztreonam+ceftazidime_avibactam");
  assert.ok(squad, "CAZ-AVI + Aztreonam squad appears in army");
  assert.equal(squad.squadType, "Synergistic");
});

/* T9: Vancomycin: vre and pseud survive (smug) */
test("T9 vancomycin: vre and pseud survive with smug mood", () => {
  const b = E.battle(["vancomycin"], ["vre", "pseud", "mrsa"], { site: "general" });
  const vre = b.lanes.survivors.find((x) => x.targetId === "vre");
  const pseud = b.lanes.survivors.find((x) => x.targetId === "pseud");
  assert.ok(vre && vre.mood === "smug");
  assert.ok(pseud && pseud.mood === "smug");
});

/* T10: Cefepime: efaecalis survives */
test("T10 cefepime: efaecalis survives", () => {
  const b = E.battle(["cefepime"], ["efaecalis", "pseud"], { site: "general" });
  const ef = b.lanes.survivors.find((x) => x.targetId === "efaecalis");
  assert.ok(ef && ef.status === "not_expected");
});

/* T11: Vancomycin + pip-taz -> high_warning; non-synergy union never labelled Synergistic */
test("T11 vancomycin + piptazo -> high_warning; non-synergy never labelled Synergistic", () => {
  const haz = E.hazards(["vancomycin", "piptazo"], ["mrsa", "pseud"]);
  assert.equal(haz.highWarnings.length, 1);
  assert.equal(haz.synergies.length, 0);

  const army = E.rank([{ id: "mrsa", must: true }, { id: "pseud", must: true }], { site: "general", useLocal: false });
  const vp = army.candidates.find((c) => c.drugIds.slice().sort().join("+") === "piptazo+vancomycin");
  assert.ok(vp && vp.squadType !== "Synergistic");
  assert.equal(vp.squadType, "Complementary");
});

/* T12: Every non-null ORG_MAP name resolves in ABG_STORE */
test("T12 every ORG_MAP store name resolves in ABG_STORE", () => {
  for (const colId of Object.keys(S.ORG_MAP)) {
    const orgName = S.ORG_MAP[colId];
    if (!orgName) continue;
    const drugs = g.ABG_STORE.drugsFor("india", orgName, {});
    assert.ok(drugs.length > 0, orgName + " resolves drugs in ABG_STORE");
  }
});

/* T13: Unrefined cre = worst case across children with typeNotKnown */
test("T13 unrefined cre uses worst case across children and flags type not known", () => {
  const r = E.resolve("ceftazidime_avibactam", "cre", { site: "general" });
  assert.equal(r.status, "not_expected");
  assert.equal(r.typeNotKnown, true);
  assert.equal(r.unrefined, true);
});

/* T14: Finish them for [ceftriaxone] on ecoli + bfrag + pseud -> no hard_exclude, exact kills count */
test("T14 finishThem on [ceftriaxone] for ecoli+bfrag+pseud obeys hard_exclude and counts kills", () => {
  const ft = E.finishThem(["ceftriaxone"], ["ecoli", "bfrag", "pseud"], { site: "general", useLocal: false });
  assert.equal(ft.mode, "add");
  assert.equal(ft.totalSurvivors, 2);
  assert.ok(ft.suggestions.length > 0);
  for (const sg of ft.suggestions) {
    const haz = E.hazards(["ceftriaxone", sg.addDrug], ["ecoli", "bfrag", "pseud"]);
    assert.equal(haz.hardExcludes.length, 0, sg.addDrug + " must not violate hard_exclude");
    assert.ok(sg.killedCount >= 1 && sg.killedCount <= 2);
  }
});

/* T15: Meropenem + metronidazole -> hard_exclude, not in army */
test("T15 meropenem + metronidazole -> hard_exclude and absent from army", () => {
  const haz = E.hazards(["meropenem", "metronidazole"], ["ecoli", "bfrag"]);
  assert.ok(haz.hardExcludes.length > 0);
  const army = E.rank([{ id: "ecoli", must: true }, { id: "bfrag", must: true }], { site: "general", useLocal: false });
  const bad = army.candidates.find((c) => c.drugIds.slice().sort().join("+") === "meropenem+metronidazole");
  assert.equal(bad, undefined);
});

/* T17: urine-only drugs are not King for an unspecified site */
test("T17 fosfomycin/nitrofurantoin capped at variable for General site, expected for cystitis", () => {
  assert.equal(E.resolve("fosfomycin", "ecoli", { site: "general" }).status, "variable");
  assert.equal(E.resolve("nitrofurantoin", "ecoli", { site: "general" }).status, "variable");
  assert.equal(E.resolve("fosfomycin", "ecoli", { site: "lower_uti" }).status, "expected");
  const army = E.rank([{ id: "ecoli", must: true }], { site: "general", useLocal: false });
  assert.notEqual(army.candidates[0].drugIds[0], "fosfomycin");
});

/* T18: Reserve drugs are never the Wise pick when a non-Reserve option is as complete */
test("T18 Reserve (colistin) never leads when a non-Reserve regimen covers all must-kill bugs", () => {
  const army = E.rank([{ id: "ecoli", must: true }, { id: "bfrag", must: true }, { id: "pseud", must: true }], { site: "general", scope: "india", useLocal: false });
  const lead = army.candidates[0];
  assert.ok(lead.maxAware < 3, "leader has no Reserve drug: " + lead.name);
  assert.ok(lead.drugIds.indexOf("colistin") === -1, "colistin is not the lead");
  army.candidates.forEach((c) => { if (c.maxAware >= 3) assert.notEqual(c.wise, true); });
});

/* T19: antibiotic-antibiotic interaction rules (senior clinician pass, 2026-12-13) */
test("T19 interaction rules: QT, 50S antagonism, meningitis antagonism, kidney, line note", () => {
  const ids = (h) => h.hazards.map((x) => x.ruleId);
  const qt = E.hazards(["levofloxacin", "azithromycin"], ["atyp"]);
  assert.ok(ids(qt).includes("ph_qt") && qt.highWarnings.length >= 1, "FQ + macrolide QT warning");
  assert.ok(E.hazards(["azithromycin", "clindamycin"], ["strep"]).hardExcludes.some((x) => x.ruleId === "ph_50s_antag"), "macrolide + clindamycin never together");
  E.rank([{ id: "nmen", must: true }], { site: "cns" });
  assert.ok(E.hazards(["doxycycline", "ceftriaxone"], ["nmen"]).hardExcludes.some((x) => x.ruleId === "ph_cns_static_bl"), "static + beta-lactam blocked in meningitis");
  E.rank([{ id: "strep", must: true }], { site: "general" });
  assert.ok(!E.hazards(["doxycycline", "ceftriaxone"], ["strep"]).hazards.some((x) => x.ruleId === "ph_cns_static_bl"), "allowed outside meningitis");
  assert.ok(E.hazards(["colistin", "vancomycin"], ["acineto"]).highWarnings.some((x) => x.ruleId === "ph_colistin_glyco"), "colistin + vancomycin kidney alarm");
  const ag = E.hazards(["ampicillin", "gentamicin"], ["efaecalis"]);
  assert.ok(ids(ag).includes("ph_bl_ag_line"), "separate lines note");
  assert.equal(ag.highWarnings.length, 0, "line note is info only, no ranking penalty");
  const t = ag.hazards.find((x) => x.ruleId === "ph_bl_ag_line");
  assert.ok(/Ampicillin/.test(t.body) && !/\{drugs\}/.test(t.body), "drug names filled in");
});

/* T20: everyday antibiotics come first (owner 2026-12-13) */
test("T20 everyday regimens rank before specialist / last-resort ones", () => {
  const tg = ["ecoli", "kleb", "pseud", "mssa", "strep", "hflu", "atyp", "legio", "bfrag", "oralana"].map((id) => ({ id, must: true }));
  const army = E.rank(tg, { site: "general", scope: "india", useLocal: false });
  const firstSpecial = army.candidates.findIndex((c) => !c.everyday);
  const lastEveryday = army.candidates.map((c) => c.everyday).lastIndexOf(true);
  assert.ok(firstSpecial === -1 || lastEveryday < firstSpecial, "no specialist option above an everyday one");
  const tige = army.candidates.findIndex((c) => c.drugIds.indexOf("tigecycline") !== -1);
  const meroAzi = army.candidates.findIndex((c) => c.drugIds.slice().sort().join("+") === "azithromycin+meropenem");
  if (tige !== -1 && meroAzi !== -1) assert.ok(meroAzi < tige, "meropenem + azithromycin above any tigecycline regimen");
});

/* T21: other-medicine checks exist for the key drugs */
test("T21 MED_CLASH covers carbapenem-valproate, linezolid-SSRI, macrolide/FQ QT", () => {
  const C = g.BC_SAFETY.MED_CLASH;
  assert.ok(/valproate/i.test(C.meropenem) && /valproate/i.test(C.ertapenem));
  assert.ok(/SSRI/.test(C.linezolid));
  assert.ok(/QT/.test(C.azithromycin) && /QT/.test(C.levofloxacin));
});

/* T22: weakest local number decides below 80%; missing numbers never jump ahead of tested drugs */
test("T22 local-resistance ranking: MSSA gets a beta-lactam, Klebsiella untested drug borrows its family", () => {
  const ms = E.rank([{ id: "mssa", must: true }, { id: "strep", must: true }], { site: "general", scope: "india", useLocal: false });
  assert.ok(!/Vancomycin/.test(ms.candidates[0].name), "MSSA + Strep must not lead with vancomycin, got " + ms.candidates[0].name);
  const kl = E.rank([{ id: "kleb", must: true }], { site: "general", scope: "india", useLocal: false });
  const iAs = kl.candidates.findIndex((c) => c.name === "Amp-Sulbactam");
  const iMe = kl.candidates.findIndex((c) => c.name === "Meropenem");
  if (iAs !== -1 && iMe !== -1) assert.ok(iMe < iAs, "meropenem (37%) above untested amp-sulbactam");
  const ten = ["ecoli","kleb","pseud","mssa","strep","hflu","atyp","legio","bfrag","oralana"].map((id) => ({ id, must: true }));
  const big = E.rank(ten, { site: "general", scope: "india", useLocal: false });
  assert.ok(!/Amox-Clav \+ Ciprofloxacin/.test(big.candidates[0].name), "17% E. coli regimen must not lead");
});

/* T16: Determinism across 100 runs */
test("T16 deterministic output and order across 100 runs", () => {
  const ctx = { site: "intra_abdominal", scope: "india", useLocal: false };
  const targets = [{ id: "ecoli", must: true }, { id: "bfrag", must: true }, { id: "pseud", must: true }];
  const base = E.rank(targets, ctx).candidates.map((c) => c.drugIds.join("+") + ":" + c.title).join("|");
  for (let i = 0; i < 100; i++) {
    const cur = E.rank(targets, ctx).candidates.map((c) => c.drugIds.join("+") + ":" + c.title).join("|");
    assert.equal(cur, base);
  }
});

/* Title ladder tests (5 known drugs by weighted breadth & COVERAGE row index) */
test("Title ladder: meropenem King, piptazo Queen/King, colistin Emperor/Empress, metronidazole Squire, ceftriaxone Duke/Duchess", () => {
  const idxOf = (id) => DATA.COVERAGE.findIndex((r) => S.getMeta(r.agent).id === id);
  const mero = E.titleFor("meropenem");
  assert.equal(mero.rank, "King");
  assert.equal(mero.word, idxOf("meropenem") % 2 === 0 ? "King" : "Queen");
  assert.equal(mero.word, "King");
  assert.ok(/media\/bugcompass\/warriors\/king-[mf]\.webp$/.test(mero.img));

  const pip = E.titleFor("piptazo");
  assert.equal(pip.rank, "King");
  assert.equal(pip.word, idxOf("piptazo") % 2 === 0 ? "King" : "Queen");
  assert.equal(pip.word, "Queen");

  const col = E.titleFor("colistin");
  assert.equal(col.rank, "Emperor");
  assert.equal(col.word, idxOf("colistin") % 2 === 0 ? "Emperor" : "Empress");
  assert.equal(col.word, "Empress");
  assert.ok(/media\/bugcompass\/warriors\/emperor-[mf]\.webp$/.test(col.img));

  const mtz = E.titleFor("metronidazole");
  assert.equal(mtz.rank, "Squire");
  assert.equal(mtz.word, "Squire");
  assert.ok(/media\/bugcompass\/warriors\/squire-[mf]\.webp$/.test(mtz.img));

  const cro = E.titleFor("ceftriaxone");
  assert.equal(cro.rank, "Duke");
  assert.equal(cro.word, idxOf("ceftriaxone") % 2 === 0 ? "Duke" : "Duchess");
  assert.equal(cro.word, "Duchess");

  /* Watch non-carbapenem (piptazo) is not royalGuard when non-wise; Reserve/carbapenem is */
  const army = E.rank([{ id: "ecoli", must: true }], { site: "general", useLocal: false });
  const pipCand = army.candidates.find((c) => c.drugIds.join("+") === "piptazo");
  assert.equal(pipCand.royalGuard, false, "Watch non-carbapenem is not royalGuard");
  const meroCand = army.candidates.find((c) => c.drugIds.join("+") === "meropenem");
  assert.equal(meroCand.royalGuard, true, "Watch-carbapenem non-wise is royalGuard");
});

/* Additional prompt clinical checks + Art + UI smoke */
test("Clinical additions (rifampicin cap, OXA-48, MBL, colistin) & Art/UI smoke", () => {
  assert.equal(E.resolve("rifampicin", "mssa", { site: "general" }).status, "variable");
  assert.equal(E.resolve("meropenem_vaborbactam", "cre_oxa48", { site: "general" }).status, "not_expected");
  assert.equal(E.resolve("imipenem_relebactam", "cre_oxa48", { site: "general" }).status, "not_expected");
  assert.equal(E.resolve("aztreonam_avibactam", "cre_mbl", { site: "general" }).status, "expected");
  assert.equal(E.resolve("aztreonam", "cre_mbl", { site: "general" }).status, "variable");
  assert.equal(E.resolve("cefiderocol", "cre_mbl", { site: "general" }).status, "variable");
  assert.equal(E.resolve("colistin", "cre_kpc", { site: "general" }).status, "variable");

  /* Art SVG fallback + 3D WebP checks */
  for (const id of Object.keys(A.BUG_SPEC)) {
    for (const mood of ["idle", "sad", "dizzy", "shielded", "smug", "fog"]) {
      const svg = A.bug(id, mood);
      assert.ok(svg.indexOf('role="img"') !== -1 && svg.indexOf("<svg") === 0, id + " " + mood);
      const html3d = A.bug3d(id, mood, { size: 64 });
      assert.ok(html3d.indexOf("<img ") !== -1 && html3d.indexOf("onerror=") !== -1, id + " 3d " + mood);
      assert.ok(html3d.indexOf("media/bugcompass/bugs/") !== -1);
    }
  }
  assert.ok(A.bugImgPath("cre_mbl", "smug").endsWith("/cre-smug.webp"));
  assert.ok(A.bugImgPath("vre", "sad").endsWith("/efaecium-sad.webp"));
  assert.ok(A.bug3d("mrsa", "shielded").indexOf("bc-shield-wall") !== -1);
  assert.ok(A.bug3d("ecoli", "fog").indexOf("bc-fog-veil") !== -1);

  for (const c of Object.keys(A.COSTUME_PAL)) {
    for (const t of ["Emperor", "King", "Queen", "Prince", "Duke", "Knight", "Soldier", "Squire"]) {
      const svg = A.warrior(c, t, { gen: 3 });
      assert.ok(svg.indexOf('role="img"') !== -1 && svg.indexOf("<svg") === 0, c + " " + t);
    }
  }
  const w3d = A.warrior3d("meropenem", null, { size: 64, lazy: true });
  assert.ok(w3d.indexOf("warriors/king-m.webp") !== -1 && w3d.indexOf('loading="lazy"') !== -1);

  /* UI render smoke + top-layer dialogs + zero em-dash check */
  const htmlIntro = U.renderIntroHtml();
  assert.ok(htmlIntro.indexOf("bc-intro") !== -1, "intro HTML renders");
  assert.equal(htmlIntro.indexOf("\u2014"), -1, "no em-dash in Intro HTML");

  const htmlDoors = U.render({});
  assert.ok(htmlDoors.indexOf("bc-doors") !== -1, "door choice screen rendered");
  assert.equal(htmlDoors.indexOf("\u2014"), -1, "no em-dash in Doors HTML");

  U._state.introOpen = false;
  U._state.screen = "armoury";
  const htmlArmoury = U.render({});
  assert.ok(htmlArmoury.indexOf("bc-armoury") !== -1, "Armoury renders");
  assert.ok(htmlArmoury.indexOf("King Meropenem") !== -1, "shows King Meropenem title");
  assert.ok(htmlArmoury.indexOf("Kills ") !== -1 && htmlArmoury.indexOf("Details") !== -1, "plain spectrum + Details link");
  assert.ok(htmlArmoury.indexOf('id="bcArmouryResults"') !== -1, "separate results container for search focus");
  assert.equal(htmlArmoury.indexOf("\u2014"), -1, "no em-dash in Armoury HTML");

  /* Partial search update never replaces #bcSearch */
  const mockBody = g.document.createElement("div");
  let renderCalls = 0;
  U.input({ target: { id: "bcSearch", value: "cef" } }, { root: mockBody, render() { renderCalls++; } });
  assert.equal(renderCalls, 0, "typing in search must NOT re-render whole tab");
  assert.ok(mockBody.querySelector("#bcArmouryResults").innerHTML.indexOf("Duchess Ceftriaxone") !== -1);
  U._state.search = "";

  const htmlSettings = U.renderSettingsHtml({ site: "general", scope: "india", useLocal: false });
  assert.ok(htmlSettings.indexOf("bc-settings-sheet") !== -1, "Settings bottom sheet renders");
  assert.equal(htmlSettings.indexOf("\u2014"), -1, "no em-dash in Settings sheet HTML");

  const htmlTitles = U.renderTitlesHtml();
  assert.ok(htmlTitles.indexOf("Emperor / Empress") !== -1 && htmlTitles.indexOf("Squire") !== -1);
  assert.equal(htmlTitles.indexOf("\u2014"), -1, "no em-dash in Titles sheet HTML");

  U._state.cart = ["ceftriaxone"];
  U._state.screen = "battle";
  const htmlBattle = U.render({});
  assert.ok(htmlBattle.indexOf("bc-hero-card") !== -1, "Battle hero card renders");
  assert.ok(htmlBattle.indexOf("Escaped (not covered)") !== -1, "Plain lane title Escaped");
  assert.ok(htmlBattle.indexOf("Killed (covered)") !== -1, "Plain lane title Killed");
  assert.ok(htmlBattle.indexOf("Finish them") !== -1);
  assert.equal(htmlBattle.indexOf("\u2014"), -1, "no em-dash in Battle HTML");

  const reportHtml = U.buildBattleReportHtml({ site: "general", scope: "india", useLocal: false });
  assert.ok(reportHtml.indexOf("BugCompass battle report") !== -1 && reportHtml.indexOf("logo-128.webp") !== -1);
  assert.ok(reportHtml.indexOf("Duchess Ceftriaxone") !== -1);
  assert.ok(reportHtml.indexOf("For teaching and decision support, not a prescription.") !== -1);
  assert.equal(reportHtml.indexOf("\u2014"), -1, "no em-dash in Report HTML");

  U._state.wanted = [{ id: "ecoli", must: true }, { id: "bfrag", must: true }, { id: "pseud", must: true }];
  U._state.screen = "army";
  const htmlArmy = U.render({});
  assert.ok(htmlArmy.indexOf("bc-wcard") !== -1);
  assert.ok(htmlArmy.indexOf("What do the titles mean?") !== -1, "title guide link shown");
  assert.ok(htmlArmy.indexOf("Covers 3 of your 3 bugs") !== -1, "coverage medal shown");
  assert.ok(htmlArmy.indexOf("Strong drug, but save it for when the best first choice fails.") !== -1, "Royal Guard plain explanation shown");
  assert.equal(htmlArmy.indexOf("\u2014"), -1, "no em-dash in Army HTML");
});

/* Grouped hazards (3 beta-lactams -> 1 entry naming all 3), no doubled prefix, single view toggle, cart rows, Remove extras + Undo */
test("Grouped hazards: 3 beta-lactams -> 1 entry naming all 3, no doubled prefix, battle UI & report clean", () => {
  const fourCart = ["ceftriaxone", "levofloxacin", "ceftazidime", "cefepime"];
  const haz = E.hazards(fourCart, []);
  assert.equal(haz.hazards.length, 1, "3 beta-lactams grouped into 1 hazard entry");
  assert.equal(haz.hardExcludes.length, 1);
  assert.deepEqual(Array.from(haz.hazards[0].drugs), ["ceftriaxone", "ceftazidime", "cefepime"]);
  assert.ok(haz.hazards[0].body.indexOf("Ceftriaxone, Ceftazidime and Cefepime") !== -1, "body names all 3 beta-lactams");
  assert.ok(!/^(?:Do not combine|Don't combine|Kidney alarm):\s*(?:Do not combine|Don't combine|Kidney alarm)/i.test(haz.hazards[0].text), "no doubled prefix in engine hazard text");

  U._state.introOpen = false;
  U._state.cart = fourCart.slice();
  U._state.screen = "battle";
  U._state.view = "battle";
  U._state.hazardsExpanded = false;
  U._state.undoBanner = null;

  const htmlBattle = U.render({});
  assert.ok(!/(?:Do not combine|Don't combine|Kidney alarm|Safety warning|Safety note):\s*(?:Do not combine|Don't combine|Kidney alarm)/i.test(htmlBattle), "no doubled prefix in battle banner");
  assert.equal((htmlBattle.match(/bc-banner-danger/g) || []).length, 1, "exactly 1 red danger banner for 3 beta-lactams");
  assert.equal((htmlBattle.match(/class="bc-cart-row"/g) || []).length, 4, "4 tidy full-width cart rows");
  assert.ok(htmlBattle.indexOf("bc-view-toggle") !== -1 && htmlBattle.indexOf("Table view") !== -1, "single view toggle shows Table view");
  assert.equal(htmlBattle.indexOf('role="group" aria-label="Result view"'), -1, "old two-button segment removed");
  assert.ok(htmlBattle.indexOf("Remove extras") !== -1, "Remove extras action shown for hard_exclude");
  assert.equal(htmlBattle.indexOf("\u2014"), -1, "no em-dash in 4-drug battle HTML");

  const repHtml = U.buildBattleReportHtml({ site: "general", scope: "india", useLocal: false });
  assert.ok(!/(?:Do not combine|Don't combine|Kidney alarm|Safety warning|Safety note):\s*(?:Do not combine|Don't combine|Kidney alarm)/i.test(repHtml), "no doubled prefix in battle report");
  assert.equal((repHtml.match(/class="bcr-warn"/g) || []).length, 1, "1 grouped warning in battle report");

  /* Remove extras removes Ceftazidime & Cefepime, leaves Ceftriaxone + Levofloxacin, and Undo restores */
  const mockApi = { root: g.document.createElement("div"), render() {}, toast() {} };
  const fakeBtn = { getAttribute: (k) => (k === "data-bc" ? "remove-hazard-extras" : k === "data-keep" ? "ceftriaxone" : k === "data-remove" ? "ceftazidime,cefepime" : null) };
  U.click({ target: { closest: () => fakeBtn } }, mockApi);
  assert.deepEqual(Array.from(U._state.cart), ["ceftriaxone", "levofloxacin"], "Remove extras keeps first beta-lactam + non-beta-lactam");
  assert.ok(U._state.undoBanner && U._state.undoBanner.prevCart.length === 4, "Undo fallback stores previous 4-drug cart");
  const undoBtn = { getAttribute: (k) => (k === "data-bc" ? "undo-extras" : null) };
  U.click({ target: { closest: () => undoBtn } }, mockApi);
  assert.deepEqual(Array.from(U._state.cart), fourCart, "Undo restores all 4 drugs");

  /* > 2 distinct hazard rules cap at 2 visible + expand toggle */
  U._state.cart = ["meropenem", "ertapenem", "ceftriaxone", "vancomycin"];
  U._state.hazardsExpanded = false;
  const htmlMany = U.render({});
  assert.equal((htmlMany.match(/role="alert"/g) || []).length, 2, "max 2 hazard banners visible by default");
  assert.ok(htmlMany.indexOf("+1 more warning") !== -1, "shows +1 more warning expand button");
});

if (fails > 0) {
  console.error("\n" + fails + " test(s) FAILED");
  process.exit(1);
}
console.log("\nAll BugCompass tests PASSED");
