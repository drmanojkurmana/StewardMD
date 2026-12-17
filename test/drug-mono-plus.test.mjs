/* drug-mono-plus.js (flag smd_mono_plus): pure helpers, store, flag-off behaviour, no dashes. */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const FIX = JSON.parse(readFileSync(new URL("./fixtures/mono-plus-fixture.json", import.meta.url), "utf8"));
const BLIN = JSON.parse(readFileSync(new URL("../worker/data/gold/Blinatumomab.json", import.meta.url), "utf8"));

// A tiny localStorage for the store and the flag.
function mem() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), clear: () => m.clear() }; }
globalThis.localStorage = mem();
const MP = require("../drug-mono-plus.js");
const DASH = /[–—]/;
const clone = (o) => JSON.parse(JSON.stringify(o));

beforeEach(() => { globalThis.localStorage.clear(); });

test("flag is on by default and off with smd_mono_plus=0", () => {
  assert.equal(MP.on(), true);
  localStorage.setItem("smd_mono_plus", "0");
  assert.equal(MP.on(), false);
});

test("boxed lines: authored boxed array wins", () => {
  assert.deepEqual(MP.boxedLines(FIX), FIX.boxed);
});

test("boxed lines: derived from BOXED WARNING pearls when no boxed array", () => {
  const L = MP.boxedLines(BLIN);
  assert.equal(L.length, 2);
  assert.match(L[0], /^CRS: may be life-threatening or fatal/);
  assert.match(L[1], /^Neurotoxicity including ICANS: /);
  assert.ok(!/BOXED WARNING/.test(L.join(" ")));
});

test("boxed lines: from the label when neither boxed nor pearls has it", () => {
  const g = clone(FIX); delete g.boxed; g.pearls = ["Ordinary pearl"];
  const L = MP.boxedLines(g);
  assert.equal(L.length, 1, "the all-caps WARNING heading is skipped");
  assert.equal(L[0], "Serious infections leading to hospitalization or death occurred.");
  const none = clone(g); delete none.label;
  assert.deepEqual(MP.boxedLines(none), []);
  assert.equal(MP.boxedCardHTML(none), "");
});

test("label text: shouted boxed warning reads as a sentence, repeated heading dropped", () => {
  const g = { generic: "Old", label: { "Boxed warning": "PELIOSIS HEPATIS HAS BEEN REPORTED IN PATIENTS RECEIVING ANDROGENS. IT CAN BE FATAL.", "Dosage forms and strengths": "3 DOSAGE FORMS AND STRENGTHS Tablets: 2.5 mg." } };
  assert.deepEqual(MP.boxedLines(g), ["Peliosis hepatis has been reported in patients receiving androgens."]);
  assert.match(MP.formsHTML(g), /<div class="mp-fl">Tablets: 2.5 mg.<\/div>/);
});

test("badges: boxed, labs, infusion and read time", () => {
  const h = MP.badgesHTML(FIX);
  assert.match(h, /data-mp-jump="boxed">Boxed warning</);
  assert.match(h, /data-mp-jump="screen">Labs needed</);
  assert.match(h, /data-mp-jump="infusion">IV infusion</);
  assert.match(h, /\d+ min read/);
  const plain = { generic: "Plain", summary: "short" };
  const p = MP.badgesHTML(plain);
  assert.ok(!/Boxed warning|Labs needed|IV infusion/.test(p));
  assert.match(p, />1 min read</);
  assert.match(p, /class="mp-badge mp-b-grey mp-meta"/, "read time is meta text, not a tappable tag");
  assert.ok(!/data-mp-save/.test(MP.headHTML("Plain")), "Save is not in the page header any more (it is in the top bar)");
});

test("read time counts authored text only, never the verbatim label", () => {
  const g = { generic: "X", summary: Array(1000).fill("word").join(" ") };
  assert.equal(MP.readMinutes(g), 5);
  g.label = { "Clinical studies": Array(10000).fill("word").join(" ") };
  assert.equal(MP.readMinutes(g), 5);
});

test("strengths: authored forms, then label, then brand rows", () => {
  assert.match(MP.formsHTML(FIX), /100 mg\/10 mL single-dose vial/);
  const g = clone(FIX); delete g.forms;
  const fromLabel = MP.formsHTML(g);
  assert.match(fromLabel, /From the FDA label/);
  assert.ok(!DASH.test(fromLabel), "label dash is normalised");
  delete g.label;
  const brands = [{ form: "Injection", pack: "1 vial" }, { form: "Injection", pack: "1 vial" }, { form: "Tablet", pack: "10 tablets" }];
  const fb = MP.formsHTML(g, brands);
  assert.match(fb, /From Indian brand listings/);
  assert.equal((fb.match(/class="mp-chip"/g) || []).length, 2, "duplicate form + pack collapsed");
  assert.equal(MP.formsHTML(g, []), "");
});

test("screening checklist lists every test with its tag", () => {
  const h = MP.screeningHTML(FIX);
  assert.match(h, /Before the first dose/);
  assert.equal((h.match(/<li>/g) || []).length, 3);
  assert.match(h, /mp-tag">Hep B</);
});

test("infusion steps render in order", () => {
  const h = MP.infusionHTML(FIX);
  const i1 = h.indexOf("50 mg/hour"), i2 = h.indexOf("Increase by 50 mg/hour"), i3 = h.indexOf("400 mg/hour");
  assert.ok(i1 > 0 && i2 > i1 && i3 > i2);
  assert.match(h, /over at least 90 minutes/);
  assert.equal(MP.infusionHTML({ generic: "X" }), "");
});

test("lab calendar marks exactly the cells in `at`", () => {
  const h = MP.labcalHTML(FIX);
  const rows = h.split("<tbody>")[1].split("</tr>").filter((r) => r.includes("<th"));
  assert.equal(rows.length, 3);
  FIX.labcal.rows.forEach((r, ri) => {
    const on = [...rows[ri].matchAll(/<td class="mp-on" data-col="(\d+)"/g)].map((m) => Number(m[1]));
    assert.deepEqual(on, r.at, r.lab);
    assert.equal((rows[ri].match(/<td/g) || []).length, FIX.labcal.cols.length);
  });
  assert.match(h, /colspan="2"><span>Start</);
  assert.match(h, /colspan="5"><span>Maintenance</);
  assert.match(h, /per routine patient management/);
});

test("verify note only when something is unchecked", () => {
  assert.match(MP.verifyHTML(FIX), /Not checked against the label/);
  const g = clone(FIX); g.verify.unchecked = [];
  assert.equal(MP.verifyHTML(g), "");
});

test("jump bar from rendered sections, de-duplicated", () => {
  const h = MP.jumpBarHTML([{ key: "boxed" }, { key: "dose" }, { key: "dose" }, { key: "labcal" }]);
  assert.equal((h.match(/data-mp-jump=/g) || []).length, 3);
  assert.match(h, />Fold all</);
  assert.equal((h.match(/data-mp-fold=/g) || []).length, 1, "one fold toggle, not two links");
  assert.match(h, /class="mp-jc mp-jc-red on" data-mp-jump="boxed" aria-current="true">Boxed warning</, "first tab starts current");
  assert.match(h, />Labs</);
  assert.equal(MP.jumpBarHTML([{ key: "dose" }]), "", "one section needs no bar");
  assert.equal(MP.secKey("Contraindications & Cautions"), "contra");
  assert.equal(MP.secKey("Renal / Hepatic"), "organ");
});

test("saved store toggles, de-dups case-insensitively", () => {
  assert.equal(MP.toggleSave("Blinatumomab"), true);
  assert.equal(MP.isSaved("blinatumomab"), true);
  assert.equal(MP.toggleSave("BLINATUMOMAB"), false);
  assert.deepEqual(MP.saved(), []);
});

test("recent store: newest first, de-duplicated, at most 12", () => {
  for (let i = 0; i < 15; i++) MP.pushRecent("Drug" + i);
  MP.pushRecent("drug5");
  const r = MP.recent();
  assert.equal(r.length, 12);
  assert.equal(r[0], "drug5");
  assert.equal(r.filter((x) => x.toLowerCase() === "drug5").length, 1);
  assert.equal(r[1], "Drug14");
});

test("shelf shows Saved and Recently viewed only when there is something", () => {
  assert.equal(MP.shelfHTML(), "");
  MP.toggleSave("Abrocitinib"); MP.pushRecent("Dupilumab");
  const h = MP.shelfHTML();
  assert.match(h, /Saved[\s\S]*data-mp-open="Abrocitinib"/);
  assert.match(h, /Recently viewed[\s\S]*data-mp-open="Dupilumab"/);
});

test("flag off: every renderer returns empty and the store writes nothing", () => {
  localStorage.setItem("smd_mono_plus", "0");
  for (const fn of ["boxedCardHTML", "badgesHTML", "formsHTML", "screeningHTML", "infusionHTML", "labcalHTML", "verifyHTML"]) assert.equal(MP[fn](FIX), "", fn);
  assert.equal(MP.jumpBarHTML([{ key: "a" }, { key: "b" }]), "");
  assert.equal(MP.saveBtnHTML("X"), "");
  assert.equal(MP.interactBtnHTML("X"), "");
  assert.equal(MP.headHTML("X"), "");
  MP.pushRecent("X"); assert.equal(MP.toggleSave("X"), false);
  assert.equal(localStorage.getItem("smd_drug_recent"), null);
  assert.equal(localStorage.getItem("smd_drug_saved"), null);
  assert.equal(MP.shelfHTML(), "");
});

test("nothing the module renders contains an em or en dash", () => {
  const g = clone(FIX);
  g.boxed = ["Infections — test first"]; g.forms = [["Pen", "40 mg – 0.4 mL"]];
  MP.toggleSave("A — B");
  const all = [MP.boxedCardHTML(g), MP.badgesHTML(g), MP.formsHTML(g), MP.screeningHTML(g), MP.infusionHTML(g), MP.labcalHTML(g),
    MP.verifyHTML(g), MP.jumpBarHTML(MP.sectionsIn(null).concat([{ key: "boxed" }, { key: "dose" }])), MP.saveBtnHTML("X"), MP.interactBtnHTML("X"),
    MP.boxedCardHTML(BLIN), MP.badgesHTML(BLIN), MP.formsHTML(BLIN)].join("");
  assert.ok(!DASH.test(all), "dash found");
  const src = readFileSync(new URL("../drug-mono-plus.js", import.meta.url), "utf8").replace(/\\u201[34]/g, "");
  assert.ok(!DASH.test(src), "literal dash in source");
});
