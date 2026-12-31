/* test/maik-freecheck.test.mjs — unit, normalisation, performance, and server integration tests
 * for the zero-cost MaiK grounding check (kb/ai/maik-freecheck.js + functions/api/ai/[[path]].js).
 *
 * Run: node --test --experimental-test-module-mocks --experimental-sqlite test/maik-freecheck.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const FC = require("../kb/ai/maik-freecheck.js");
const FC_DATA = require("../kb/ai/maik-freecheck-data.js");
const { onRequest } = await import(new URL("../functions/api/ai/[[path]].js", import.meta.url));

/* ── 1. Extraction (Indian units, ranges, per-kg, mcg, per day) ─────────────────────────────── */

test("extraction: Indian units (lakh, crore, gm, cumm, mg%, g%, drops, Indian commas)", () => {
  const txt = "Platelets 1.5 lakh/cumm (1,50,000/mm3), Hb 11.5 g%, Cr 1.4 mg%, benzylpenicillin 12 lakh units IV, ceftriaxone 2 gm IV, vitamin D 60000 IU, eye drops 2 gtts, ORS 1 crore organisms.";
  const f = FC.extractFacts(txt);
  const fams = f.items.map((x) => x.fam + ":" + (x.kind === "single" ? x.v : x.lo + "-" + x.hi));
  assert.ok(fams.includes("cellcount:150000"), "1.5 lakh/cumm and 1,50,000/mm3 extract to cellcount:150000");
  assert.ok(fams.includes("g/dl:11.5"), "g% normalises to g/dl");
  assert.ok(fams.includes("mg/dl:1.4"), "mg% normalises to mg/dl");
  assert.ok(fams.includes("iu:1200000"), "12 lakh units normalises to iu:1200000");
  assert.ok(fams.includes("mass:2000"), "2 gm normalises to mass:2000");
  assert.ok(fams.includes("iu:60000"), "60000 IU extracts to iu:60000");
  assert.ok(fams.includes("drops:2"), "2 gtts extracts to drops:2");
  assert.ok(fams.includes("count:10000000") || f.items.some((x) => x.v === 10000000), "crore extracts 1e7");
});

test("extraction: ranges (10-15 mg/kg, en-dash, to, cross-unit 500 mg - 1 g, 1-2 lakh/mm3)", () => {
  const f = FC.extractFacts("Paracetamol 10-15 mg/kg/dose, ibuprofen 5–10 mg/kg, fluid 10 to 20 mL/kg, amoxicillin 500 mg - 1 g, platelets 1-2 lakh/mm3.");
  const ranges = f.items.filter((x) => x.kind === "range");
  assert.ok(ranges.some((r) => r.fam === "mass/kg/dose" && r.lo === 10 && r.hi === 15), "10-15 mg/kg/dose range");
  assert.ok(ranges.some((r) => r.fam === "mass/kg" && r.lo === 5 && r.hi === 10), "en-dash 5–10 mg/kg range");
  assert.ok(ranges.some((r) => r.fam === "vol/kg" && r.lo === 10 && r.hi === 20), "10 to 20 mL/kg range");
  assert.ok(ranges.some((r) => r.fam === "mass" && r.lo === 500 && r.hi === 1000), "cross-unit 500 mg - 1 g range");
  assert.ok(ranges.some((r) => r.fam === "cellcount" && r.lo === 100000 && r.hi === 200000), "1-2 lakh/mm3 scales both endpoints");
});

test("extraction: per-kg, per-day, mcg / µg / μg, slash combos, BP", () => {
  const f = FC.extractFacts("Dopamine 5 mcg/kg/min, norepinephrine 0.1 µg/kg/min, fentanyl 50 μg IV, amoxicillin 40 mg per kg per day, co-amoxiclav 875/125 mg, BP 120/80 mmHg.");
  assert.ok(f.items.some((x) => x.fam === "mass/kg/min" && x.v === 5), "5 mcg/kg/min");
  assert.ok(f.items.some((x) => x.fam === "mass/kg/min" && x.v === 0.1), "0.1 µg/kg/min");
  assert.ok(f.items.some((x) => x.fam === "mass" && x.v === 0.05), "50 μg (Greek mu) -> 0.05 mg");
  assert.ok(f.items.some((x) => x.fam === "mass/kg/day" && x.v === 40), "40 mg per kg per day -> mass/kg/day:40");
  assert.ok(f.items.some((x) => x.kind === "combo" && x.fam === "mass" && x.c1 === 875 && x.c2 === 125), "875/125 mg combo");
  assert.ok(f.items.some((x) => x.kind === "combo" && x.fam === "mmhg" && x.c1 === 120 && x.c2 === 80), "120/80 mmHg BP");
});

test("extraction: ignores patient age phrases and ICD-10 codes", () => {
  const f = FC.extractFacts("In a 65-year-old (70 y/o) with T42.4 poisoning, give naloxone 0.4 mg IV.");
  assert.equal(f.items.length, 1);
  assert.equal(f.items[0].fam, "mass");
  assert.equal(f.items[0].v, 0.4);
});

/* ── 2. Normalisation ──────────────────────────────────────────────────────────────────────── */

test("normalisation: mass, volume, IU, Indian units, frequencies, and UK/US drug names", () => {
  const cases = [
    ["Give 1 g IV.", "Administer 1000 mg IV."],
    ["Give fentanyl 50 mcg IV.", "Administer fentanyl 0.05 mg IV."],
    ["Give 1 L NS over 2 hours.", "Infuse 1000 mL normal saline over 120 minutes."],
    ["Benzylpenicillin 1.2 million units IV.", "Benzylpenicillin 12 lakh IU IV."],
    ["Platelets 150,000/mm3.", "Platelets 1.5 lakh/cumm."],
    ["Hb 10.5 g/dL, creatinine 1.2 mg/dL.", "Hb 10.5 g%, creatinine 1.2 mg%."],
    ["Amoxycillin 500 mg twice daily.", "Amoxicillin 1 g per day."],
    ["Frusemide 40 mg IV.", "Furosemide 40 mg IV."],
    ["Adrenaline 0.5 mg IM.", "Epinephrine 500 mcg IM."]
  ];
  for (const [src, ans] of cases) {
    const r = FC.checkGrounding(ans, src, { appData: null });
    assert.deepEqual(r.unsupported, [], `Expected supported: "${ans}" against "${src}", got ${JSON.stringify(r.unsupported)}`);
  }
});

test("normalisation: ranges allow contained values and reject out-of-range values", () => {
  const src = "Paediatric paracetamol: 10-15 mg/kg per dose every 6 hours.";
  assert.deepEqual(FC.checkGrounding("Give paracetamol 12 mg/kg every 6 hours.", src, { appData: null }).unsupported, []);
  assert.deepEqual(FC.checkGrounding("Give paracetamol 10-15 mg/kg/dose.", src, { appData: null }).unsupported, []);
  const high = FC.checkGrounding("Give paracetamol 25 mg/kg per dose.", src, { appData: null });
  assert.ok(high.unsupported.includes("25 mg/kg/dose"), "out-of-range 25 mg/kg/dose flagged");
  const wide = FC.checkGrounding("Give paracetamol 5-20 mg/kg/dose.", src, { appData: null });
  assert.ok(wide.unsupported.includes("5-20 mg/kg/dose"), "wider range 5-20 mg/kg/dose flagged");
});

/* ── 3. Supported vs Unsupported (sources + StewardMD drug & dose data) ──────────────────────── */

test("supported vs unsupported: StewardMD app drug/dose data backs real drugs & doses", () => {
  const src = "For outpatient CAP, start amoxicillin 500 mg PO TDS for 5 days.";
  // Supported by source OR StewardMD's own drug & dose data
  const ok = FC.checkGrounding("Give amoxicillin 500 mg PO TDS for 5 days, or paracetamol 10-15 mg/kg/dose (or 650 mg) for fever, or ceftriaxone 2 g IV.", src);
  assert.deepEqual(ok.unsupported, []);

  // Unsupported doses for real drugs + unknown drug + unsupported lab threshold
  const bad = FC.checkGrounding("Give amoxicillin 999 mg PO TDS for 21 days, digoxin 500 mg once daily, or inventicillin 250 mg daily; transfuse if Hb < 4 g/dL.", src);
  assert.ok(bad.unsupported.includes("999 mg"), "999 mg amoxicillin flagged");
  assert.ok(bad.unsupported.includes("21 days"), "21 days duration flagged");
  assert.ok(bad.unsupported.includes("500 mg"), "digoxin 500 mg flagged (not cross-spliced from 500 mg amoxicillin)");
  assert.ok(bad.unsupported.includes("inventicillin"), "fabricated drug inventicillin flagged");
  assert.ok(bad.unsupported.includes("250 mg"), "250 mg for inventicillin flagged");
  assert.ok(bad.unsupported.includes("4 g/dl"), "Hb 4 g/dL flagged");
});

test("cross-splicing guard: a dose belonging to drug A in source does not verify drug B in answer", () => {
  const src = "Paracetamol 500 mg every 6 hours. Digoxin 0.25 mg once daily.";
  const r = FC.checkGrounding("Give digoxin 500 mg once daily.", src);
  assert.deepEqual(r.unsupported, ["500 mg"]);
});

test("false-positive guard: clinical prose classes and non-drug suffix words are not flagged", () => {
  const ans = "Avoid nephrotoxic drugs, sulfates, statins, thiazides, carbapenems, cephalosporins, triptans, gliptins, and receptor blockers; assess survivor status and reservoir control.";
  const r = FC.checkGrounding(ans, "Manage sepsis promptly.");
  assert.deepEqual(r.unsupported, []);
});

test("data coverage: StewardMD data bundle includes drugs.js, dose-rules, treatments, NLEM", () => {
  assert.ok(FC_DATA.generics.length >= 2000);
  assert.ok(Object.keys(FC_DATA.doses).length >= 1500);
  assert.ok(FC_DATA.doses.paracetamol, "paracetamol dose data loaded");
  assert.ok(FC_DATA.doses.digoxin, "digoxin dose data loaded");
  assert.ok(FC_DATA.doses.amoxicillin, "amoxicillin dose data loaded");
});

/* ── 4. Performance (< 5 ms for 2,000-word answer, zero network) ───────────────────────────── */

test("performance: 2,000-word clinical answer verifies in under 5 ms with zero network", () => {
  const para = "For community-acquired pneumonia in adults without comorbidities, start amoxicillin 500 mg orally three times daily for 5 days or 1 g twice daily. In hospitalized patients, administer ceftriaxone 2 g IV once daily plus azithromycin 500 mg IV or orally once daily for 5 to 7 days. For paediatric patients, paracetamol 10-15 mg/kg per dose every 6 hours may be given for fever. Monitor SpO2 above 92% and maintain systolic blood pressure above 90 mmHg with crystalloid boluses of 500 mL if hypotensive. Reassess clinical stability at 48-72 hours and switch from IV to oral therapy when afebrile for 24 hours. ";
  let big = "";
  while (big.split(/\s+/).length < 2000) big += para;
  const src = "Outpatient CAP: amoxicillin 500 mg PO TDS for 5-7 days. Inpatient: ceftriaxone 2 g IV OD plus azithromycin 500 mg OD. Target SpO2 >= 92%, SBP >= 90 mmHg. Fluid bolus 500 mL crystalloid. Switch IV to PO at 48-72 hours once afebrile for 24 hours.";

  // Warm isolate index (done at server boot)
  FC.checkGrounding("Amoxicillin 500 mg", src);

  const realFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = () => { fetched++; throw new Error("network forbidden"); };
  try {
    // Best of 5: the 5 ms limit is the check's own cost; shared CI runners add one-off pauses (GC, noisy neighbours).
    let res, ms = Infinity;
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); res = FC.checkGrounding(big, src); ms = Math.min(ms, performance.now() - t0); }
    assert.equal(fetched, 0, "zero network calls");
    assert.deepEqual(res.unsupported, []);
    assert.ok(ms < 5, `2,000-word check took ${ms.toFixed(2)} ms (limit: 5 ms)`);
  } finally {
    globalThis.fetch = realFetch;
  }
});

/* ── 5. Server integration (/explain JSON, cache, SSE stream, /verify) ──────────────────────── */

function fakeKv() {
  const m = new Map();
  return { _m: m, get: async (k, t) => (m.has(k) ? (t === "json" ? JSON.parse(m.get(k)) : m.get(k)) : null), put: async (k, v) => { m.set(k, v); }, list: async () => ({ keys: [], list_complete: true }) };
}

async function callAi(env, seg, body, query = "", extraHeaders = {}) {
  const waits = [];
  const res = await onRequest({
    request: new Request("https://stewardmd.in/api/ai/" + seg + query, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json", "X-SMD-Device": "dev-freecheck" }, extraHeaders),
      body: JSON.stringify(body)
    }),
    env,
    params: { path: [seg] },
    waitUntil: (p) => waits.push(p)
  });
  const text = await res.text();
  await Promise.allSettled(waits);
  return { status: res.status, text };
}

test("server /explain returns unsupported items with JSON answer, cache hit, and SSE stream (no env.AI)", async () => {
  const kv = fakeKv();
  const realFetch = globalThis.fetch;
  let answerText = "Give amoxicillin 999 mg PO TDS for 21 days or inventicillin 250 mg.";
  globalThis.fetch = async (u) => {
    if (String(u).includes("generateContent")) {
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: answerText }] } }] }));
    }
    return new Response("{}");
  };
  const env = { AI_PROVIDER: "developer", GEMINI_API_KEY: "k", MAIK_KV: kv, MAIK_ANSWER_CACHE: "1" };
  const pkg = {
    question: "treatment of outpatient pneumonia",
    grounding: [{ diseaseId: "cap", name: "CAP", knowledge: [{ section: "treatment", text: "Amoxicillin 500 mg PO TDS for 5 days." }] }],
    retrieved: [
      { diseaseId: "uti", section: "rx", text: "Nitrofurantoin 100 mg BD for cystitis." },
      { diseaseId: "cap", section: "rx", text: "Outpatient pneumonia: amoxicillin 500 mg PO TDS for 5 days." }
    ]
  };
  try {
    // 1. JSON response carries unsupported items
    const r1 = await callAi(env, "explain", { package: pkg });
    const j1 = JSON.parse(r1.text);
    assert.equal(r1.status, 200);
    assert.ok(Array.isArray(j1.unsupported) && j1.unsupported.includes("999 mg") && j1.unsupported.includes("inventicillin"),
      "JSON /explain returns unsupported items: " + JSON.stringify(j1.unsupported));

    // 2. Cache hit + SSE stream carries unsupported items on done event
    const r2 = await callAi(env, "explain", { package: pkg }, "?stream=1", { Accept: "text/event-stream" });
    assert.match(r2.text, /"delta":/);
    assert.match(r2.text, /"done":true.*"unsupported":\[.*"999 mg"/, "SSE stream done event carries unsupported items");

    // 3. Supported answer returns unsupported: []
    answerText = "Start amoxicillin 500 mg PO three times daily for 5 days.";
    const r3 = await callAi(env, "explain", { package: pkg, regen: true });
    const j3 = JSON.parse(r3.text);
    assert.deepEqual(j3.unsupported, []);

    // 4. Answer with NO retrieved sources returns unsupported: []
    answerText = "Give amoxicillin 999 mg.";
    const r4 = await callAi(env, "explain", { package: { question: "general question", grounding: [], retrieved: [] } });
    const j4 = JSON.parse(r4.text);
    assert.deepEqual(j4.unsupported, []);

    // 5. MAIK_FREECHECK="0" disables check cleanly
    const r5 = await callAi(Object.assign({}, env, { MAIK_FREECHECK: "0" }), "explain", { package: pkg, regen: true });
    const j5 = JSON.parse(r5.text);
    assert.deepEqual(j5.unsupported, []);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("server /verify ships ON by default with zero-cost check and honours MAIK_VERIFY=0", async () => {
  const envOn = {};
  const r1 = JSON.parse((await callAi(envOn, "verify", {
    text: "Start amoxicillin 999 mg daily.",
    package: { grounding: [{ text: "Amoxicillin 500 mg TID." }] }
  })).text);
  assert.equal(r1.checked, true);
  assert.deepEqual(r1.unsupported, ["999 mg"]);

  const rOff = JSON.parse((await callAi({ MAIK_VERIFY: "0" }, "verify", {
    text: "Start amoxicillin 999 mg daily.",
    package: { grounding: [{ text: "Amoxicillin 500 mg TID." }] }
  })).text);
  assert.equal(rOff.checked, false);
  assert.equal(rOff.disabled, true);
});

/* ── 6. Client wiring (reasoning.js stream passthrough + maikCompose + home.js flag/formatting) ─ */

import { readFileSync } from "node:fs";

const REASONING_SRC = readFileSync(new URL("../reasoning.js", import.meta.url), "utf8");
const HOME_SRC = readFileSync(new URL("../home.js", import.meta.url), "utf8");

function makeStreamClient({ isNative = false, fetchImpl, xhrCtor } = {}) {
  const i = REASONING_SRC.indexOf("explainGroundedStream: function (pkg, opts, onDelta) {");
  assert.ok(i > -1, "explainGroundedStream must exist");
  const j = REASONING_SRC.indexOf("\n    },\n    // Imaging Assist", i);
  assert.ok(j > i, "explainGroundedStream end marker found");
  const src = REASONING_SRC.slice(i, j + 6);
  const win = {
    SMD_IS_NATIVE: isNative,
    CapacitorWebFetch: isNative ? fetchImpl : undefined,
    CapacitorWebXMLHttpRequest: xhrCtor ? { fullObject: xhrCtor } : undefined,
    TextDecoder: globalThis.TextDecoder
  };
  const factory = new Function("fetch", "ReadableStream", "AbortController", "TextDecoder", "setTimeout", "clearTimeout", "window",
    "function aiBase(){return '/api/ai';} function aiOn(){return true;}" +
    "function aiHeaders(){return Promise.resolve({'Content-Type':'application/json'});} function withAppCheck(h){return h;}" +
    "return {" + src + ", explainGrounded: function(){ return Promise.resolve({ text: 'fallback' }); }};");
  return factory(fetchImpl, globalThis.ReadableStream, globalThis.AbortController, globalThis.TextDecoder, setTimeout, clearTimeout, win);
}

test("client reasoning.js: explainGroundedStream passes unsupported items from Web SSE done event", async () => {
  const sse = 'data: {"delta":"Give amoxicillin 999 mg."}\n\ndata: {"done":true,"unsupported":["999 mg","inventicillin"]}\n\n';
  const body = new ReadableStream({
    start(c) { c.enqueue(new TextEncoder().encode(sse)); c.close(); }
  });
  const cli = makeStreamClient({
    fetchImpl: async () => new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } })
  });
  const deltas = [];
  const res = await cli.explainGroundedStream({ question: "q" }, {}, (d) => deltas.push(d));
  assert.equal(res.text, "Give amoxicillin 999 mg.");
  assert.deepEqual(res.unsupported, ["999 mg", "inventicillin"]);
  assert.ok(deltas.length >= 1);
});

test("client reasoning.js: explainGroundedStream passes unsupported items from Native XHR SSE done event", async () => {
  class FakeXHR {
    open() {}
    setRequestHeader() {}
    send() {
      this.responseText = 'data: {"delta":"Give amoxicillin 999 mg."}\n\n';
      if (this.onprogress) this.onprogress();
      this.responseText += 'data: {"done":true,"unsupported":["999 mg"]}\n\n';
      if (this.onload) this.onload();
    }
    abort() {}
  }
  const cli = makeStreamClient({ isNative: true, fetchImpl: async () => {}, xhrCtor: FakeXHR });
  const res = await cli.explainGroundedStream({ question: "q" }, {}, () => {});
  assert.equal(res.text, "Give amoxicillin 999 mg.");
  assert.deepEqual(res.unsupported, ["999 mg"]);
});

test("client reasoning.js: maikCompose renders quiet unsupported line and honours smd_maik_freecheck=0", () => {
  const i = REASONING_SRC.indexOf("function maikEsc(s)");
  const j = REASONING_SRC.indexOf("// Safe Markdown", i);
  const slice = REASONING_SRC.slice(i, j);
  const makeCompose = (lsVal) => {
    const ls = { getItem: (k) => (k === "smd_maik_freecheck" ? lsVal : null) };
    return new Function("localStorage", "rIco", slice + "\nreturn maikCompose;")(ls, () => "");
  };
  const pkg = { reasoning: { differential: [] } };
  const htmlOn = makeCompose(null)(pkg, { text: "Give amoxicillin 999 mg.", unsupported: ["999 mg", "inventicillin"] });
  assert.match(htmlOn, /Not found in the cited references: 999 mg, inventicillin\. Check before use\./);
  assert.match(htmlOn, /class="maik-verify maik-freecheck"/);

  const htmlOff = makeCompose("0")(pkg, { text: "Give amoxicillin 999 mg.", unsupported: ["999 mg"] });
  assert.doesNotMatch(htmlOff, /Not found in the cited references/);
});

test("client home.js: freeCheckOn defaults ON, supports ?freecheck=0/1, and maikFreeCheckText formats cleanly", () => {
  const i = HOME_SRC.indexOf("function freeCheckOn()");
  const j = HOME_SRC.indexOf("function flagged()", i);
  assert.ok(i > -1 && j > i, "freeCheckOn and maikFreeCheckText present in home.js");
  const slice = HOME_SRC.slice(i, j);
  function runWith(search, initial) {
    const store = Object.assign({}, initial || {});
    const ls = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    };
    const fn = new Function("location", "localStorage", slice + "\nreturn { freeCheckOn: freeCheckOn, maikFreeCheckText: maikFreeCheckText };");
    return { api: fn({ search: search || "" }, ls), store };
  }
  assert.equal(runWith("").api.freeCheckOn(), true, "default ON");
  assert.equal(runWith("?freecheck=0").api.freeCheckOn(), false, "?freecheck=0 disables");
  assert.equal(runWith("", { smd_maik_freecheck: "0" }).api.freeCheckOn(), false, "localStorage 0 disables");
  assert.equal(runWith("?freecheck=1", { smd_maik_freecheck: "0" }).api.freeCheckOn(), true, "?freecheck=1 re-enables");

  const { api } = runWith("");
  assert.equal(api.maikFreeCheckText([]), "");
  assert.equal(api.maikFreeCheckText(["999 mg", "inventicillin"]), "Not found in the cited references: 999 mg, inventicillin. Check before use.");
  assert.equal(
    api.maikFreeCheckText(["1 mg", "2 mg", "3 mg", "4 mg", "5 mg", "6 mg", "7 mg", "8 mg", "9 mg", "10 mg"]),
    "Not found in the cited references: 1 mg, 2 mg, 3 mg, 4 mg, 5 mg, 6 mg, 7 mg, 8 mg (+2 more). Check before use."
  );
  assert.doesNotMatch(api.maikFreeCheckText(["999 mg"]), /[\u2013\u2014]/, "no en-dash or em-dash in app-facing text");
});
