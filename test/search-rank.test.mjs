// test/search-rank.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
globalThis.window = globalThis;
const mod = await import("../search.js");
const S = globalThis.SMD_SEARCH || mod.default;

test("terms: lowercases, trims, splits, drops empties", () => {
  assert.deepEqual(S.terms("  MELD  score "), ["meld", "score"]);
  assert.deepEqual(S.terms(""), []);
});

test("score: exact > prefix > word-prefix > substring > keyword > none", () => {
  const t = ["meld"];
  assert.equal(S.score(t, { title: "MELD", sub: "", kw: "" }), 100);
  assert.equal(S.score(t, { title: "MELD-Na", sub: "", kw: "" }), 90);
  assert.equal(S.score(t, { title: "Liver MELD", sub: "", kw: "" }), 80);
  assert.equal(S.score(t, { title: "Unmelded", sub: "", kw: "" }), 60);
  assert.equal(S.score(t, { title: "Liver score", sub: "", kw: "meld cirrhosis" }), 40);
  assert.equal(S.score(t, { title: "CrCl", sub: "", kw: "" }), 0);
});

test("score: every term must hit (AND), score is the mean of per-term bests", () => {
  const item = { title: "Insulin sliding scale", sub: "", kw: "" };
  assert.equal(S.score(["insulin", "scale"], item), 85);   // (90 + 80) / 2
  assert.equal(S.score(["insulin", "kidney"], item), 0);
});

test("score: fuzzy only for terms of 4+ chars, 1 edit for <=5 chars", () => {
  assert.equal(S.score(["menigitis"], { title: "Meningitis", sub: "", kw: "" }), 25);
  assert.equal(S.score(["mel"], { title: "Mld", sub: "", kw: "" }), 0);
});

test("rank: sorts by score then category weight then title, applies limit", () => {
  const items = [
    { cat: "kb",    title: "Insulinoma", sub: "", kw: "" },
    { cat: "tools", title: "Insulin",    sub: "", kw: "" },
    { cat: "calcs", title: "Insulin",    sub: "", kw: "" },
    { cat: "calcs", title: "CrCl",       sub: "", kw: "" },
  ];
  const out = S.rank("insulin", items, { limit: 3 });
  assert.deepEqual(out.map(i => i.cat + ":" + i.title), ["tools:Insulin", "calcs:Insulin", "kb:Insulinoma"]);
});

test("CATS is ordered and every entry has key, label, icon", () => {
  assert.deepEqual(S.CATS.map(c => c.key), ["tools", "calcs", "drugs", "kb", "proto", "kits", "learn", "syn", "icd", "settings"]);
  for (const c of S.CATS) { assert.ok(c.label && c.icon); }
});

test("providers: tools provider maps SMD_HOME_TOOLS and adds aliases", () => {
  globalThis.SMD_HOME_TOOLS = () => [{ act: "kardiox", tt: "KardiQ X AI", sub: "ECG", ic: "" }];
  const p = S.providers().find(p => p.cat === "tools");
  const it = p.items().find(i => i.id === "kardiox");
  assert.equal(it.title, "KardiQ X AI");
  assert.match(it.kw, /electrocardiogram/);
  assert.equal(S.rank("ecg", p.items())[0].id, "kardiox");
});

test("providers: settings items carry the toggle title", () => {
  globalThis.SMD_SETTINGS_INDEX = () => [{ id: "maikperf", title: "Show AI response time", sub: "x", key: "smd_maik_perf", group: "exp" }];
  const p = S.providers().find(p => p.cat === "settings");
  assert.equal(p.items()[0].title, "Show AI response time");
});

test("providers: every provider is sync (items) or async (query), never both", () => {
  for (const p of S.providers()) assert.ok((typeof p.items === "function") !== (typeof p.query === "function"), p.cat);
});

test("askItem: always produced, carries the query", () => {
  assert.equal(S.askItem("dka").title, 'Ask MaiK about "dka"');
});

test("providers: preRanked async providers keep their own ranking; kits still uses rank()", () => {
  const byCat = Object.fromEntries(S.providers().map(p => [p.cat, p]));
  assert.equal(byCat.kb.preRanked, true);
  assert.equal(byCat.proto.preRanked, true);
  assert.equal(byCat.drugs.preRanked, true);
  assert.equal(byCat.icd.preRanked, true);
  assert.ok(!byCat.kits.preRanked);
});

test("kbProvider + setQuery: preserves KB abbreviations, synonyms, typos, body-text matches, and exact title order", async () => {
  // Load real KB + kb-search.js inside an isolated DOM vm running search.js
  const kbCtx = { window: null };
  kbCtx.window = kbCtx;
  vm.createContext(kbCtx);
  for (const f of ["kb/dist/kb.enrichment.js", "kb/dist/kb.enrichment.2.js"]) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), kbCtx);
  }
  vm.runInContext("var module = { exports: {} };\n" + fs.readFileSync(path.join(ROOT, "kb/ai/ambig-abbrev.js"), "utf8") + "\nwindow.MAIK_AMBIG = module.exports;", kbCtx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "kb-search.js"), "utf8"), kbCtx);
  const idx = kbCtx.SMD_KBSEARCH.buildIndex(kbCtx.KB_ENRICHMENT.byId, {});
  kbCtx.SMD_KBSEARCH.warmStep(idx, 1e9);

  function makeEl(tag) {
    const cls = new Set();
    const attrs = {};
    const el = {
      tagName: tag.toUpperCase(),
      style: {},
      classList: { add: c => cls.add(c), remove: c => cls.delete(c), contains: c => cls.has(c), toggle: (c, f) => f ? cls.add(c) : cls.delete(c) },
      hidden: false,
      disabled: false,
      value: "",
      innerHTML: "",
      scrollLeft: 0,
      scrollTop: 0,
      addEventListener: () => {},
      removeEventListener: () => {},
      setAttribute: (k, v) => { attrs[k] = String(v); },
      getAttribute: k => attrs[k] || null,
      focus: () => {},
      blur: () => {},
      querySelectorAll: () => [],
      querySelector: sel => {
        if (sel === "#usInput") return el._input;
        if (sel === "#usBody") return el._body;
        if (sel === "#usChips") return el._chips;
        if (sel === "#usClear") return el._clear;
        if (sel === "#usCancel") return el._cancel;
        return null;
      }
    };
    return el;
  }

  let panelEl = null;
  const g = {
    document: {
      readyState: "complete",
      documentElement: { classList: { add: () => {}, remove: () => {} } },
      createElement: tag => {
        const el = makeEl(tag);
        if (tag === "section") {
          el._input = makeEl("input");
          el._body = makeEl("div");
          el._chips = makeEl("div");
          el._clear = makeEl("button");
          el._cancel = makeEl("button");
          panelEl = el;
        }
        return el;
      },
      body: { classList: { add: () => {}, remove: () => {} }, appendChild: () => {} },
      getElementById: () => null,
      addEventListener: () => {}
    },
    localStorage: { getItem: () => "[]", setItem: () => {}, removeItem: () => {} },
    location: { search: "" },
    navigator: {},
    setTimeout,
    clearTimeout,
    SMD_KB: {
      searchAsync: (q, lim) => Promise.resolve(kbCtx.SMD_KBSEARCH.search(idx, q, { limit: lim || 40 }).map(x => x.d)),
      open: () => {}
    },
    SMD_KITS: {
      on: () => true,
      loadKits: () => Promise.resolve(),
      groups: () => [["med", "Medicine"]],
      kits: () => [
        { id: "neph", label: "Nephrology kit", short: "neph", group: "med", tools: [], sections: [] },
        { id: "card", label: "Cardiology kit", short: "card", group: "med", tools: [], sections: [] }
      ],
      _tools: {}
    },
    MEDAPI: {
      searchCompositions: q => Promise.resolve(q === "crocin" ? { results: [{ composition: "Paracetamol", class: "Analgesic" }] } : { results: [] })
    },
    SMD_ICD: {
      localSearch: q => Promise.resolve(q === "dental abscess" ? [{ id: "icd10:K04.7", code: "K04.7", title: "Periapical abscess without sinus", system: "ICD-10" }] : [])
    }
  };
  g.window = g;
  g.self = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "search.js"), "utf8"), g, { filename: "search.js" });
  await new Promise(r => setTimeout(r, 10));

  async function kbRowsFor(q) {
    g.SMD_SEARCH.setQuery(q);
    await new Promise(r => setTimeout(r, 260));
    const m = [...panelEl._body.innerHTML.matchAll(/data-cat="kb" data-id="([^"]+)"[^>]*>.*?<span class="us-row-t">([^<]+)<\/span>/g)];
    return m.map(x => ({ id: x[1], title: x[2] }));
  }

  // Abbreviations & synonyms
  const mi = await kbRowsFor("MI");
  assert.equal(mi[0]?.id, "acs", "MI should surface Acute coronary syndrome first");

  const aki = await kbRowsFor("AKI");
  assert.equal(aki[0]?.id, "aki", "AKI should surface Acute kidney injury first");

  const tb = await kbRowsFor("tb");
  assert.equal(tb[0]?.id, "PULMONARY_TB", "tb should surface Pulmonary Tuberculosis first");

  const dka = await kbRowsFor("dka");
  assert.equal(dka[0]?.id, "dka", "dka should surface Diabetic ketoacidosis first");

  const cap = await kbRowsFor("cap");
  assert.equal(cap[0]?.id, "CAP", "cap should surface Community Acquired Pneumonia first");

  const pe = await kbRowsFor("pe");
  assert.equal(pe[0]?.id, "pe", "pe should surface Pulmonary embolism first");

  const ha = await kbRowsFor("heart attack");
  assert.equal(ha[0]?.id, "acs", "heart attack synonym should surface Acute coronary syndrome first");

  // Typo tolerance (5+ letters): Diabetes Mellitus appears in top 4
  const diab = await kbRowsFor("diabetis");
  assert.ok(diab.some(r => r.id === "diabetes_mellitus"), "diabetis typo should include Diabetes Mellitus in top 4");

  // Body-only term: Koplik spots -> Measles
  const koplik = await kbRowsFor("koplik");
  assert.equal(koplik[0]?.id, "measles", "body-only term koplik should surface Measles (Rubeola)");

  // Body-text tier ranks strictly below title/alias matches (e.g. kussmaul: alias on pericardial_disease_long_case > body on hhs/diabetes_mellitus)
  const kuss = await kbRowsFor("kussmaul");
  assert.equal(kuss[0]?.id, "pericardial_disease_long_case");
  assert.ok(kuss.slice(1).some(r => r.id === "hhs" || r.id === "diabetes_mellitus"), "body hits appear after title/alias match");

  // Exact title hit order preserved
  const sep = await kbRowsFor("sepsis");
  assert.equal(sep[0]?.id, "SEPSIS");
  const dm = await kbRowsFor("diabetes mellitus");
  assert.equal(dm[0]?.id, "diabetes_mellitus");

  // Non-preRanked kitsProvider is still filtered by rank(), while preRanked drugs/icd keep synonym hits
  g.SMD_SEARCH.setQuery("crocin");
  await new Promise(r => setTimeout(r, 260));
  assert.match(panelEl._body.innerHTML, /data-cat="drugs" data-id="Paracetamol"/, "preRanked drugsProvider keeps API synonym match");
  assert.doesNotMatch(panelEl._body.innerHTML, /data-cat="kits"/, "unfiltered kitsProvider is still filtered by rank()");

  g.SMD_SEARCH.setQuery("dental abscess");
  await new Promise(r => setTimeout(r, 260));
  assert.match(panelEl._body.innerHTML, /data-cat="icd" data-id="icd10:K04\.7"/, "preRanked icdProvider keeps bedside synonym match");
});
