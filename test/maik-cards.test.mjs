// Card answers: a plain disease question is laid out from its checked card; anything narrower goes to the model.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
globalThis.window = globalThis;
const require = createRequire(import.meta.url), C = require("../maik-cards.js"), L = require("../maik-local.js");
const card = { n: "Scrub typhus", s: "A rickettsial infection. Spread by mites.", features: ["Incubation period of 6\u201321 days", "Eschar at the bite site"],
  treatment: [[0, "Doxycycline 100 mg orally twice daily for 7 days"], [1, "Azithromycin, if pregnant"]], src: { treatment: ["CMDT 2025"], features: ["ICMR 2019"] } };
globalThis.fetch = async (p) => ({ ok: true, json: async () => /names/.test(p) ? { "scrub typhus": "st", "dengue fever": "dg" } : { st: card } });
const ask = (q, h) => C.answer(q, h || [], L.continues), seen = [{ q: "Scrub typhus" }];

test("a disease name gets headings, bullets, bold and book names", async () => {
  const r = await ask("Scrub typhus"), t = r.text;
  assert.match(t, /## Clinical features\n- /); assert.match(t, /\*\*First line\*\*\n- \*\*Doxycycline 100 mg/);
  assert.deepEqual(r.refs, ["Indian Council of Medical Research (ICMR) guidelines", "Current Medical Diagnosis & Treatment (CMDT)"]); assert.doesNotMatch(t, /Sources|by AI/);
  assert.doesNotMatch(t, /6\*\*/, "bold never cuts a number range");
});
test("references are full book names, once each, without vague or broken entries", () => {
  assert.deepEqual(C.refs(["Standard textbooks: Harrison's 2025; Oxford Handbook 2021", "Harrison's 2022", "2024 Guideline", "minimum 12 weeks post-treatment) (MoHFW", "KDIGO, 2024", "axonal form"]),
    ["Harrison's Principles of Internal Medicine", "Oxford Handbook of Clinical Medicine", "Standard Treatment Guidelines, Ministry of Health and Family Welfare, India", "KDIGO 2024"]);
});
test("typos and follow-ups stay on the same disease", async () => {
  assert.equal((await ask("scrub tyhpus")).id, "st");
  assert.match((await ask("Tell me about it indetail", seen)).text, /Spread by mites/);
  const t = (await ask("treatment?", seen)).text;
  assert.match(t, /## Treatment/); assert.doesNotMatch(t, /Clinical features/);
});
test("a narrower question, a section the card lacks and an unknown topic go to the model", async () => {
  for (const q of ["drug of choice in pregnancy", "he is allergic to doxycycline", "dose in renal failure", "monitoring"]) assert.equal(await ask(q, seen), null, q);
  assert.equal(await ask("treatment?", [...seen, { q: "snake bite" }]), null, "never answers about the older disease");
  assert.equal(await ask("treatment?"), null);
});
test("the assistant shows the card without running the model, and only with the book switched on", async () => {
  let ran = 0; globalThis.SMD_MAIK_CARDS = C;
  globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { Llama: { available: async () => ({}), load: async () => { ran++; return {}; }, generate: async () => { ran++; return { text: "x" }; }, addListener: async () => ({ remove() {} }) } } };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.SMD_MAIK_MODELS = { PACKS: { "maik-lite": {} }, activePack: () => "maik-lite" };
  const r = await L.answer({ question: "Scrub typhus", history: [] }, { pack: "maik-lite" });
  assert.equal(r.card, "st"); assert.equal(ran, 0);
  globalThis.localStorage.getItem = (k) => (k === "smd_maik_rag_linked" ? "0" : null);
  assert.notEqual((await L.answer({ question: "Scrub typhus", history: [] }, { pack: "maik-lite" }).catch(() => ({}))).card, "st");
});
test("real data: a clinical protocol always wins over a card, in order and with its dose table", async () => {
  const fs = await import("node:fs"), root = new URL("../", import.meta.url), read = (p) => JSON.parse(fs.readFileSync(new URL("." + p, root)));
  delete require.cache[require.resolve("../maik-cards.js")]; const R = require("../maik-cards.js"), old = globalThis.fetch;
  globalThis.fetch = async (p) => ({ ok: fs.existsSync(new URL("." + p, root)), json: async () => read(p) });
  const map = read("/kb/cards/protocols.json");
  for (const id of Object.keys(map).filter((k) => k !== "_book")) for (const n of map[id]) for (const q of [n, "treatment of " + n]) {
    const r = await R.answer(q, [], null); assert.equal(r && r.id, id, q); assert.ok(r.text.length > 300 && !/\bundefined\b|\bnull\b|by AI|Sources:/.test(r.text) && r.refs.length, q);
  }
  const t = async (q, h) => (await R.answer(q, h || [], null) || {}).text || "";
  const k = await t("hyperkalemia management"); assert.match(k, /calcium gluconate/i); assert.match(k, /insulin/); assert.match(k, /\| Drug \| Dose \| Notes \|/);
  const d = await t("DKA treatment"); assert.ok(d.search(/0\.9% sodium chloride|crystalloid/i) < d.search(/0\.1 units?\/kg/i), "fluids before insulin"); assert.match(d, /potassium/i);
  assert.equal((await R.answer("dka in a child", [], null)).id, "paediatric-dka");
  assert.notEqual((await R.answer("chronic pancreatitis treatment", [], null) || {}).id, "acute-pancreatitis");
  assert.match(await t("treatment?", [{ q: "hyperkalemia" }]), /insulin/);
  for (const q of map._book) assert.equal(await R.answer(q + " treatment", [], null), null, "thin emergency card goes to the book: " + q);
  globalThis.fetch = old;
});

test("a second illness joins the case, and a disease with no summary still holds the chat (100-chat test, 2026-12-17)", async () => {
  const req = createRequire(import.meta.url), was = globalThis.fetch;
  globalThis.fetch = async (p) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(".." + p, import.meta.url), "utf8")) });
  try {
    const C = req("../maik-cards.js"), yes = () => true, first = (q, h) => h.length > 0; await C.answer("dka", [], null);
    assert.equal(C.disease("he also has chronic kidney disease stage 4"), "");
    assert.equal(C.disease("chronic kidney disease stage 4"), "chronic kidney disease");
    assert.equal(C.topic([{ q: "scrub typhus" }, { q: "he also has chronic kidney disease stage 4" }], yes), "scrub typhus");
    assert.match((await C.answer("he also has chronic kidney disease stage 4", [{ q: "scrub typhus" }], yes)).text, /^\*\*Scrub typhus: kidney disease/);   // its own kidney advice since 2026-12-18
    assert.equal(await C.answer("he also has asthma", [{ q: "scrub typhus" }], yes), null);   // the model weighs any other second illness
    assert.equal(C.topic([{ q: "measles" }, { q: "pathogenesis" }], first), "measles");
    assert.equal(C.topic([{ q: "he has gout" }], first), "gout");
    // the owner's alcohol withdrawal chat, 2026-12-17
    for (const q of ["Not very naive in medical terms", "I mean explain in medicsl terms the same topic", "explain in hindi"]) {
      assert.equal(C.how(q), true, q); assert.equal(await C.answer(q, [{ q: "gout" }], yes), null, q);
    }
    assert.equal(C.how("explain gout in simple terms"), false); assert.equal(C.how("treatment in terms of dose"), false);
  } finally { globalThis.fetch = was; }
});

test("a spelling guess never changes the type of a disease, and a loose word names none (2026-12-19)", async () => {
  const was = globalThis.fetch;
  globalThis.fetch = async (p) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(".." + p, import.meta.url), "utf8")) });
  try {
    const req = createRequire(import.meta.url); delete req.cache[req.resolve("../maik-cards.js")];   // earlier tests load made-up names
    const C = req("../maik-cards.js"), id = async (q, h) => ((await C.answer(q, h || [], () => true)) || {}).id || "";
    await C.answer("dka", [], null);
    for (const q of ["hepatitis b", "hepatitis b treatment", "hepatitis d treatment", "hepatitis e treatment"]) assert.notEqual(await id(q), "hepatitis-c", q);
    assert.equal(await id("hepatitis c treatment"), "hepatitis-c");
    assert.equal(await id("chronic hepatitis b treatment"), "chronic-hepatitis-b");
    assert.equal(C.disease("accidental hyperthermia"), "");
    assert.equal(await id("hyperkalamia treatment"), "hyperkalaemia");   // a real misspelling still works
    for (const q of ["thyroid treatment", "colitis treatment", "neutropenia causes", "epilepsy causes"]) assert.equal(await id(q), "", q);
    for (const q of ["treatment?", "investigations?"]) assert.equal(await id(q, [{ q: "type 2 respiratory failure" }]), "acute-respiratory-failure-niv-hfnc", q);   // was a kidney tubule disease
    assert.equal(C.protocolOf("non st elevation mi, what next"), ""); assert.equal(C.protocolOf("st elevation mi, what next"), "stemi");
    assert.equal(C.disease("non hodgkin lymphoma treatment"), "non hodgkin lymphoma");
    assert.equal(await id("investigations?", [{ q: "congenital heart disease management" }]), "congenital-heart-disease-and-cyanotic-spell");
    assert.equal(await id("treatment?", [{ q: "diffuse large b cell lymphoma treatment" }]), "");
  } finally { globalThis.fetch = was; }
});

test("plain hepatitis B opens the chronic page with its limit first; acute hepatitis B never does (2026-12-19)", async () => {
  const was = globalThis.fetch, req = createRequire(import.meta.url); delete req.cache[req.resolve("../maik-cards.js")]; const M = req("../maik-cards.js");
  globalThis.fetch = async (p) => ({ ok: true, json: async () => JSON.parse(readFileSync(new URL(".." + p, import.meta.url), "utf8")) });
  const ans = (q, h) => M.answer(q, h || [], L.continues), LIMIT = /^\*\*For chronic hepatitis B only/;
  try {
    for (const q of ["hepatitis b treatment", "hep b treatment", "HBV treatment", "hepatitis B"]) { const r = await ans(q); assert.equal(r && r.id, "chronic-hepatitis-b", q); assert.match(r.text, LIMIT, q); }
    const f = await ans("treatment?", [{ q: "hepatitis b" }]); assert.equal(f && f.id, "chronic-hepatitis-b"); assert.match(f.text, LIMIT);
    const c = await ans("chronic hepatitis b treatment"); assert.equal(c.id, "chronic-hepatitis-b"); assert.doesNotMatch(c.text, LIMIT);
    for (const q of ["acute hepatitis b treatment", "new hepatitis b with jaundice 2 weeks treatment", "fulminant hepatitis b treatment", "hepatitis b vaccine schedule", "hepatitis d treatment", "hepatitis e treatment"]) { const r = await ans(q); assert.notEqual(r && r.id, "chronic-hepatitis-b", q); assert.notEqual(r && r.id, "hepatitis-c", q); }
    const a = await ans("treatment?", [{ q: "acute hepatitis b" }]); assert.equal(a, null);   // opened a general card that starts with a hepatitis C drug
    assert.equal(M.protocolOf("jaundice 2 weeks, hepatitis b positive, treatment"), "");
  } finally { globalThis.fetch = was; }
});
