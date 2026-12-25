/* test/calc-dedup-ebv-ldl.test.mjs — verifies EBV and LDL deduplication, legacy ID redirects,
 * favourites/recents preservation, reference values, TG > 400 mg/dL rule, and /ref redirects.
 * node --test --experimental-test-module-mocks test/calc-dedup-ebv-ldl.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function makeMemoryStorage() {
  const m = Object.create(null);
  return {
    _m: m,
    getItem(k) { return k in m ? m[k] : null; },
    setItem(k, v) { m[k] = String(v); },
    removeItem(k) { delete m[k]; },
  };
}

function makeFakeDom() {
  const els = new Map();
  function makeEl(tag, id) {
    const cls = new Set();
    const attrs = {};
    const listeners = {};
    const el = {
      tagName: String(tag || "div").toUpperCase(),
      id: id || "",
      style: {},
      value: "",
      checked: false,
      hidden: false,
      children: [],
      options: [],
      classList: {
        add(...xs) { xs.forEach((x) => cls.add(x)); },
        remove(...xs) { xs.forEach((x) => cls.delete(x)); },
        toggle(x, f) { const on = f === undefined ? !cls.has(x) : !!f; if (on) cls.add(x); else cls.delete(x); return on; },
        contains(x) { return cls.has(x); },
      },
      setAttribute(k, v) { attrs[k] = String(v); if (k === "id") { el.id = String(v); els.set(el.id, el); } },
      getAttribute(k) { return k in attrs ? attrs[k] : null; },
      appendChild(c) { el.children.push(c); if (c && c.id) els.set(c.id, c); return c; },
      addEventListener(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
      dispatchEvent(ev) { (listeners[ev.type] || []).forEach((fn) => fn(ev)); },
      click() { (listeners.click || []).forEach((fn) => fn({ stopPropagation() {}, preventDefault() {} })); },
      focus() {},
      scrollIntoView() {},
      querySelector(sel) {
        if (sel.startsWith("#")) return els.get(sel.slice(1)) || null;
        if (sel === ".mc-score-detail" || sel === ".mc-score" || sel === ".mc-score-main" || sel === ".mc-score-verdict") {
          return els.get(sel) || (els.set(sel, makeEl("div", sel)), els.get(sel));
        }
        return null;
      },
      querySelectorAll() { return []; },
    };
    let _elHtml = "";
    Object.defineProperty(el, "innerHTML", {
      get() { return _elHtml; },
      set(v) { _elHtml = String(v || ""); doc._registerFromHtml(_elHtml); },
    });
    return el;
  }

  let _innerHTML = "";
  const doc = {
    readyState: "complete",
    head: makeEl("head"),
    body: makeEl("body"),
    addEventListener() {},
    createElement(tag) { return makeEl(tag); },
    getElementById(id) { return els.get(id) || null; },
    querySelector(sel) {
      if (sel.startsWith("#")) return els.get(sel.slice(1)) || null;
      return null;
    },
    querySelectorAll() { return []; },
    _els: els,
    _registerFromHtml(html) {
      _innerHTML = String(html || "");
      for (const m of _innerHTML.matchAll(/<(input|select|button|div|span|section)\b([^>]*)>/gi)) {
        const tag = m[1];
        const attrStr = m[2];
        const idm = /\bid="([^"]+)"/.exec(attrStr);
        if (!idm) continue;
        const el = els.get(idm[1]) || makeEl(tag, idm[1]);
        const valm = /\bvalue="([^"]*)"/.exec(attrStr);
        if (valm) el.value = valm[1];
        els.set(el.id, el);
      }
      // Capture select options for <select id="...">...</select>
      for (const sm of _innerHTML.matchAll(/<select\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gi)) {
        const sel = els.get(sm[1]);
        if (!sel) continue;
        const opts = [...sm[2].matchAll(/<option\b[^>]*value="([^"]*)"[^>]*>([^<]*)<\/option>/gi)]
          .map((om) => ({ value: om[1], textContent: om[2] }));
        sel.options = opts;
        if (opts.length && !sel.value) sel.value = opts[0].value;
      }
    },
  };
  return doc;
}

function loadCalculators(preStorage = {}, withExt = false) {
  const ls = makeMemoryStorage();
  for (const [k, v] of Object.entries(preStorage)) ls.setItem(k, v);
  const doc = makeFakeDom();
  const g = {
    document: doc,
    localStorage: ls,
    location: { search: "" },
    navigator: {},
    setTimeout,
    clearTimeout,
    setInterval() { return 0; },
    clearInterval() {},
    Event: class Event { constructor(type) { this.type = type; } },
  };
  g.window = g;
  g.self = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(path.join(ROOT, "calculators.js"), "utf8"), g, { filename: "calculators.js" });
  if (withExt) vm.runInContext(fs.readFileSync(path.join(ROOT, "calculators-ext.js"), "utf8"), g, { filename: "calculators-ext.js" });
  return { g, M: g.MEDCALC, ls, doc };
}

test("only ONE EBV calculator and ONE Friedewald LDL calculator exist in the catalog", () => {
  const { M } = loadCalculators();
  const ebvs = M._calcs.filter((c) => c.title === "Estimated Blood Volume" || c.id === "ebv" || c.id === "blood_volume");
  assert.equal(ebvs.length, 1);
  assert.equal(ebvs[0].id, "ebv");

  const ldls = M._calcs.filter((c) => /friedewald/i.test(c.title) || c.id === "ldl" || c.id === "ldl_friedewald");
  assert.equal(ldls.length, 1);
  assert.equal(ldls[0].id, "ldl");

  const listIds = new Set(M.list().map((x) => x.id));
  assert.ok(listIds.has("ebv"));
  assert.ok(listIds.has("ldl"));
  assert.equal(listIds.has("blood_volume"), false);
  assert.equal(listIds.has("ldl_friedewald"), false);
});

test("no em-dash or en-dash in ebv, ldl, or allowable_blood_loss metadata and outputs", () => {
  const { M } = loadCalculators();
  const DASH = /[‒–—―]/;
  for (const id of ["ebv", "ldl", "allowable_blood_loss"]) {
    const c = M.get(id);
    const texts = [c.title, c.desc, c.ref, ...(c.kw || [])];
    for (const f of c.inputs) {
      texts.push(f.label, f.unit || "");
      for (const o of f.opts || []) texts.push(o.t);
    }
    for (const t of texts) assert.equal(DASH.test(t), false, `${id}: unexpected dash in "${t}"`);
  }
  assert.equal(DASH.test(JSON.stringify(M.run("ebv", { wt: 70, grp: "75" }))), false);
  assert.equal(DASH.test(JSON.stringify(M.run("ldl", { tc: 200, hdl: 50, tg: 150 }))), false);
  assert.equal(DASH.test(JSON.stringify(M.run("ldl", { tc: 200, hdl: 50, tg: 450 }))), false);
});

test("old ids redirect to canonical calculators and return identical MEDCALC.get and MEDCALC.run results", () => {
  const { M } = loadCalculators();
  assert.equal(M.get("blood_volume"), M.get("ebv"));
  assert.equal(M.get("ldl_friedewald"), M.get("ldl"));

  for (const grp of ["75", "65", "70", "80", "85", "95"]) {
    const rNew = M.run("ebv", { wt: 10, grp });
    const rOld1 = M.run("blood_volume", { wt: 10, grp });
    const rOld2 = M.run("blood_volume", { wt: 10, group: grp });
    assert.deepEqual(rOld1, rNew);
    assert.deepEqual(rOld2, rNew);
  }

  for (const inp of [
    { tc: 200, hdl: 50, tg: 150 },
    { unit: "mgdl", tc: 240, hdl: 40, tg: 200 },
    { unit: "mmol", tc: 5.2, hdl: 1.3, tg: 1.7 },
    { tc: 220, hdl: 45, tg: 450 },
    { unit: "mmol", tc: 5.2, hdl: 1.3, tg: 4.8 },
  ]) {
    const rNew = M.run("ldl", inp);
    const rOld = M.run("ldl_friedewald", inp);
    assert.deepEqual(rOld, rNew);
  }
});

test("EBV reference values match Morgan & Mikhail 7e and Litman 3e across all 6 groups, with named citation and blank-select guard", () => {
  const { M } = loadCalculators();
  const c = M.get("ebv");
  assert.match(c.ref, /Morgan and Mikhail/i);
  assert.match(c.ref, /Litman/i);

  // Reference checks: weight * mL/kg
  assert.equal(M.run("ebv", { wt: 70, grp: "75" }).value, 5250); // Adult male 75 mL/kg
  assert.equal(M.run("ebv", { wt: 60, grp: "65" }).value, 3900); // Adult female 65 mL/kg
  assert.equal(M.run("ebv", { wt: 10, grp: "70" }).value, 700);  // Child 1-12 y 70 mL/kg (old blood_volume wrongly gave 800)
  assert.equal(M.run("ebv", { wt: 6, grp: "80" }).value, 480);   // Infant <1 y 80 mL/kg
  assert.equal(M.run("ebv", { wt: 3.5, grp: "85" }).value, 298); // Term neonate 85 mL/kg (297.5 -> 298)
  assert.equal(M.run("ebv", { wt: 1.5, grp: "95" }).value, 143); // Premature neonate 95 mL/kg (142.5 -> 143)

  // Blank patient group must error rather than defaulting to 70 mL/kg
  assert.ok(M.run("ebv", { wt: 70, grp: "" }).raw.err);
  assert.ok(M.run("ebv", { wt: 70 }).raw.err);
  assert.ok(M.run("ebv", { wt: 0, grp: "75" }).raw.err);

  // Allowable Blood Loss aligns with the same standard EBV table (SPA worked case: 6 kg infant 80 mL/kg, Hct 36 -> 21 = 200 mL)
  assert.equal(M.run("allowable_blood_loss", { wt: 6, ebv: "80", hi: 36, hf: 21 }).value, 200);
  assert.ok(M.run("allowable_blood_loss", { wt: 6, ebv: "", hi: 36, hf: 21 }).raw.err);
});

test("LDL Friedewald reference values, mmol/L support, TG > 400 mg/dL rule, and negative guards", () => {
  const { M } = loadCalculators();
  const c = M.get("ldl");
  assert.match(c.ref, /Friedewald.*1972/);

  // mg/dL: TC - HDL - TG/5
  const mg = M.run("ldl", { tc: 200, hdl: 50, tg: 150 });
  assert.equal(mg.value, 120);
  assert.equal(mg.unit, "mg/dL");

  // Boundary TG === 400 mg/dL is still computed: 200 - 40 - 400/5 = 80
  assert.equal(M.run("ldl", { tc: 200, hdl: 40, tg: 400 }).value, 80);

  // TG > 400 mg/dL is invalid
  const hiTg = M.run("ldl", { tc: 200, hdl: 40, tg: 401 });
  assert.ok(hiTg.raw.err);
  assert.match(hiTg.raw.err, />400 mg\/dL/);

  // mmol/L: TC - HDL - TG/2.2 (5.2 - 1.3 - 1.7/2.2 = 3.127 -> 3.1 mmol/L)
  const si = M.run("ldl", { unit: "mmol", tc: 5.2, hdl: 1.3, tg: 1.7 });
  assert.equal(si.value, 3.1);
  assert.equal(si.unit, "mmol/L");

  // TG > 4.5 mmol/L is invalid
  assert.ok(M.run("ldl", { unit: "mmol", tc: 5.2, hdl: 1.3, tg: 4.6 }).raw.err);

  // Negative values or negative LDL result error cleanly
  assert.ok(M.run("ldl", { tc: -10, hdl: 50, tg: 100 }).raw.err);
  assert.ok(M.run("ldl", { tc: 100, hdl: 80, tg: 150 }).raw.err);
});

test("MEDCALC.find resolves EBV and LDL search queries unambiguously", () => {
  const { M } = loadCalculators({}, true);
  assert.equal(M.find("estimated blood volume").id, "ebv");
  assert.equal(M.find("ebv").id, "ebv");
  assert.equal(M.find("blood volume").id, "ebv");
  assert.equal(M.find("ldl").id, "ldl");
  assert.equal(M.find("friedewald").id, "ldl");
  assert.equal(M.find("ldl cholesterol friedewald").id, "ldl");
  assert.equal(M.find("sampson ldl").id, "sampson_ldl", "unrelated Sampson equation stays distinct");
});

test("favourites and recents containing legacy ids resolve to canonical ids without breaking Apple Watch sync", async () => {
  const pre = {
    smd_watch_calc_favs: JSON.stringify(["blood_volume", "ldl_friedewald", "ebv"]),
    smd_calc_recent: JSON.stringify(["blood_volume", "ldl_friedewald"]),
  };
  const { g, M } = loadCalculators(pre);
  assert.deepEqual(Array.from(M._v2.recent()), ["ebv", "ldl"]);

  // Load native-watch.js against the same window + MEDCALC and trigger sync
  let publishedPayload = null;
  g.Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => "ios",
    Plugins: {
      WatchBridge: {
        publish: async (p) => { publishedPayload = p; },
        clear: async () => {},
      },
    },
  };
  g.firebase = {
    auth: () => ({
      currentUser: {
        uid: "doc-1",
        displayName: "Dr Test",
        getIdTokenResult: async () => ({ token: "tok", expirationTime: new Date(Date.now() + 3600e3).toISOString() }),
      },
      onAuthStateChanged(callback) { callback(this.currentUser); },
    }),
  };
  vm.runInContext(fs.readFileSync(path.join(ROOT, "native-watch.js"), "utf8"), g, { filename: "native-watch.js" });
  await new Promise((r) => setTimeout(r, 20));
  const ok = await g.SMD_APPLE_WATCH_SYNC();
  assert.equal(ok, true);
  assert.ok(publishedPayload && Array.isArray(publishedPayload.calcDefs));
  assert.deepEqual(Array.from(publishedPayload.calcDefs.map((d) => d.id)), ["ebv", "ldl"]);
});

test("MEDCALC.open redirects legacy id with prefill and fires onResult with canonical id", () => {
  const { g, M, doc } = loadCalculators();
  g.requestAnimationFrame = (fn) => fn();

  let cbRes = null;
  M.open("blood_volume", { wt: 10, group: "70" }, (id, out) => { cbRes = { id, out }; });
  assert.equal(doc.getElementById("mc_ebv_wt").value, "10");
  assert.equal(doc.getElementById("mc_ebv_grp").value, "70");
  doc.getElementById("mcCalc_ebv").click();
  assert.equal(cbRes.id, "ebv");
  assert.equal(cbRes.out.v, 700);
  assert.equal(cbRes.out.u, "mL");
});

test("/ref/calculators legacy slugs 301-redirect to canonical pages when SEO_PAGES_ON=1", async () => {
  const { onRequest } = await import("../functions/ref/[[path]].js");
  for (const [oldSlug, canonSlug] of [["blood_volume", "ebv"], ["ldl_friedewald", "ldl"]]) {
    const res = await onRequest({
      request: new Request(`https://stewardmd.in/ref/calculators/${oldSlug}`),
      env: { SEO_PAGES_ON: "1" },
    });
    assert.equal(res.status, 301);
    assert.equal(res.headers.get("location"), `https://stewardmd.in/ref/calculators/${canonSlug}`);
  }
});
