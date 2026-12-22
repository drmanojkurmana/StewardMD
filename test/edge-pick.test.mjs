/* Owner 2026-12-20: typos must still find the tool, picked by our own EmbeddingGemma, and MaiK asks before it opens.
 * The picker (edge-router.js pick) only offers; the card asks. A letter-trigram embedder stands in for EmbeddingGemma.
 * node --test test/edge-pick.test.mjs */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const store = {};
globalThis.window = globalThis;
globalThis.document = { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, addEventListener() {} }), addEventListener() {},
  getElementById: () => null, querySelector: () => null, body: { appendChild() {}, classList: { add() {}, remove() {} } }, head: { appendChild() {} } };
globalThis.localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
globalThis.SMD_HOME_TOOLS = () => [["antibiogram", "Antibiogram"], ["icu", "ICU & Ward"], ["insulin", "Insulin"], ["interactions", "Scan Meds"], ["adultref", "Adult normal values"], ["dosecalc", "Dose calculator"]].map(([act, tt]) => ({ act, tt, sub: "" }));
["calculators.js", "calculators-ext.js", "clinical-params.js", "calc-prefill.js", "search.js", "edge-runtime.js", "edge-router.js"].forEach((f) => vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), "utf8"), { filename: f }));
const E = globalThis.SMD_EDGE;
function tri(t) {   // letter trigrams, hashed into 256 slots and normalised
  const v = new Array(256).fill(0), s = " " + String(t).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() + " ";
  for (let i = 0; i + 3 <= s.length; i++) { let h = 0; for (const ch of s.slice(i, i + 3)) h = (h * 31 + ch.charCodeAt(0)) % 256; v[h]++; }
  const n = Math.hypot(...v) || 1; return v.map((x) => x / n);
}
const on = () => { globalThis.SMD_EDGE_EMBED = async (t) => tri(t); delete store.smd_edge_pick; };
const C = (kind, id, title) => ({ kind, id, title });

test("a misspelt name with no navigation word is offered, never opened: source pick", async () => {
  on();
  const r = await E.pick("glasgow coma scle", [C("calculator", "gcs", "Glasgow Coma Scale"), C("calculator", "pgcs", "Pediatric Glasgow Coma Scale PGCS"), C("tool", "icu", "ICU & Ward")]);
  assert.equal(r && r.id, "gcs"); assert.equal(r.source, "pick");
  const a = await E.pick("antibiogrm", [C("tool", "antibiogram", "Antibiogram"), C("tool", "icu", "ICU & Ward")]);
  assert.equal(a && a.id, "antibiogram");
});
test("a question is MaiK's to answer, and a disease name is not a calculator", async () => {
  on();
  assert.equal(await E.pick("how to treat sepsis", [C("kb", "sepsis", "Sepsis")]), null);
  assert.equal(await E.pick("atopic dermatitis ka ilaaj kya hai", [C("kb", "atopic_dermatitis", "Atopic dermatitis")]), null);
  assert.equal(await E.pick("bipolar disorder", [C("calculator", "dsm_bipolar", "DSM-5 Criteria for Bipolar Disorder (mania)")]), null);
  assert.equal(await E.pick("45f t2dm on glimepiride and metformin", [C("drug", "metformin", "metformin")]), null);
  assert.ok(await E.pick("could you open ehra symptom score", [C("calculator", "ehra", "EHRA Symptom Score")]), "\"could you open\" is a request, not a question");
});
test("swapped letters still count as the name (\"scoer\", \"clasisfication\")", async () => {
  on();
  const r = await E.pick("oakland scoer", [C("calculator", "oakland", "Oakland Score"), C("tool", "icu", "ICU & Ward")]);
  assert.equal(r && r.id, "oakland");
});
test("the shortlist holds a misspelt name that search alone drops", () => {
  const has = (q, title) => E.candidates(q).some((c) => c.title.indexOf(title) === 0);
  assert.ok(has("pull up apgra scre", "APGAR Score"), "a swapped short word");
  assert.ok(has("open hep scroe", "HEP Score"), "a word that matches many items");
  assert.ok(has("ruacm scroe kholo", "RUCAM score"), "a navigation word in the request");
});
test("near ties come along as alternatives so the card can ask", async () => {
  on();
  const r = await E.pick("wells score dvt", [C("calculator", "wells_dvt", "Wells Score DVT"), C("calculator", "wells_pe", "Wells Score PE")]);
  assert.equal(r && r.id, "wells_dvt");
  assert.ok(Array.isArray(r.alts));
});
test("off switch, no embedder, nothing to choose from: no card", async () => {
  on(); store.smd_edge_pick = "0";
  assert.equal(await E.pick("glasgow coma scle", [C("calculator", "gcs", "Glasgow Coma Scale")]), null);
  on(); delete globalThis.SMD_EDGE_EMBED;
  assert.equal(await E.pick("glasgow coma scle", [C("calculator", "gcs", "Glasgow Coma Scale")]), null);
  on(); assert.equal(await E.pick("glasgow coma scle", []), null);
  globalThis.SMD_EDGE_EMBED = async () => { throw new Error("embed failed"); };
  assert.equal(await E.pick("glasgow coma scle", [C("calculator", "gcs", "Glasgow Coma Scale")]), null, "a failing model is a pass, never a dead end");
  globalThis.SMD_EDGE_EMBED = () => new Promise(() => {});
  const t0 = Date.now();
  assert.equal(await E.pick("glasgow coma scle", [C("calculator", "gcs", "Glasgow Coma Scale")]), null, "a stuck model is a pass too");
  assert.ok(Date.now() - t0 < 2500, "and it gives up within PICK_MS");
});
test("route() uses the picker when no model engine is loaded", async () => {
  on();
  const r = await E.route("glasgow coma scle");
  assert.equal(r && r.id, "gcs");
  delete globalThis.SMD_EDGE_EMBED;
  assert.equal(await E.route("glasgow coma scle"), null, "without the embedder, route() passes as before");
});
